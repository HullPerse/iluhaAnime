use serde::Serialize;
use std::collections::HashMap;
use std::future::Future;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

const NETWORK_FAILURE_THRESHOLD: u32 = 3;
const NETWORK_COOLDOWNS: [Duration; 3] = [
    Duration::from_secs(120),
    Duration::from_secs(600),
    Duration::from_mins(30),
];
const BLOCK_COOLDOWNS: [Duration; 2] = [Duration::from_secs(600), Duration::from_mins(30)];
const MAX_MESSAGE_CHARS: usize = 300;

pub const KNOWN_SOURCES: [&str; 5] = ["rutracker", "nyaa", "sukebei", "erai-raws", "nekobt"];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorClass {
    Blocked,
    Auth,
    Permanent,
    Transient,
    Network,
}

#[derive(Clone, Debug)]
pub struct ScraperError {
    pub class: ErrorClass,
    pub message: String,
    pub retryable: bool,
}

impl ScraperError {
    pub fn new(class: ErrorClass, message: impl Into<String>, retryable: bool) -> Self {
        Self {
            class,
            message: message.into(),
            retryable,
        }
    }

    pub fn blocked(message: impl Into<String>) -> Self {
        let message = message.into();
        let message = if message.starts_with("blocked:") {
            message
        } else {
            format!("blocked: {message}")
        };
        Self::new(ErrorClass::Blocked, message, false)
    }

    pub fn auth(message: impl Into<String>) -> Self {
        Self::new(ErrorClass::Auth, message, false)
    }

    pub fn permanent(message: impl Into<String>) -> Self {
        Self::new(ErrorClass::Permanent, message, false)
    }

    pub fn transient(message: impl Into<String>, retryable: bool) -> Self {
        Self::new(ErrorClass::Transient, message, retryable)
    }

    pub fn network(message: impl Into<String>) -> Self {
        Self::new(ErrorClass::Network, message, true)
    }

    pub fn surface(&self) -> String {
        let message = sanitize_error_message(&self.message);
        if self.class == ErrorClass::Blocked && !message.starts_with("blocked:") {
            format!("blocked: {message}")
        } else {
            message
        }
    }
}

pub fn sanitize_error_message(message: &str) -> String {
    let collapsed = message.split_whitespace().collect::<Vec<_>>().join(" ");
    let bytes = collapsed.as_bytes();
    let mut output = String::with_capacity(collapsed.len());
    let mut cursor = 0;
    while let Some(offset) = collapsed[cursor..].find("://") {
        let colon = cursor + offset;
        let mut scheme_start = colon;
        while scheme_start > cursor {
            let byte = bytes[scheme_start - 1];
            if byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'-' | b'.') {
                scheme_start -= 1;
            } else {
                break;
            }
        }
        if scheme_start == colon {
            output.push_str(&collapsed[cursor..colon + 3]);
            cursor = colon + 3;
            continue;
        }
        output.push_str(&collapsed[cursor..scheme_start]);
        let rest_start = colon + 3;
        let url_end = collapsed[rest_start..]
            .find(|ch: char| {
                ch.is_whitespace() || matches!(ch, ')' | ']' | '>' | '"' | '\'' | ',' | ';')
            })
            .map_or(collapsed.len(), |index| rest_start + index);
        let authority = collapsed[rest_start..url_end]
            .split(['/', '?', '#'])
            .next()
            .unwrap_or_default();
        let host = authority.rsplit('@').next().unwrap_or_default();
        if !host.is_empty() {
            output.push_str(host);
        }
        cursor = url_end;
    }
    output.push_str(&collapsed[cursor..]);
    let trimmed = output.trim();
    if trimmed.chars().count() <= MAX_MESSAGE_CHARS {
        return trimmed.to_string();
    }
    let mut truncated: String = trimmed.chars().take(MAX_MESSAGE_CHARS).collect();
    truncated.push('…');
    truncated
}

pub fn looks_like_login_page(html: &str) -> bool {
    let lower = html.to_ascii_lowercase();
    let has_login_field = lower.contains("login_username") || lower.contains("login_password");
    let has_password_input = lower.contains("type=\"password\"") || lower.contains("type='password'");
    let has_login_action = lower.contains("login.php") || lower.contains("login.php?");
    has_login_field || (has_login_action && has_password_input)
}

pub fn looks_like_malformed_html(html: &str) -> bool {
    let trimmed = html.trim();
    if trimmed.len() < 32 {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    !(lower.contains("<html")
        || lower.contains("<!doctype")
        || lower.contains("<body")
        || lower.contains("<table")
        || lower.contains("<div")
        || lower.contains("<form")
        || lower.contains("<a "))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PageShape {
    Valid,
    Login,
    Malformed,
}

pub fn classify_html_page(html: &str) -> PageShape {
    if looks_like_login_page(html) {
        return PageShape::Login;
    }
    if looks_like_malformed_html(html) {
        return PageShape::Malformed;
    }
    PageShape::Valid
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum BreakerState {
    Closed,
    Open,
    HalfOpen,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Admission {
    Allowed { probe: bool },
    Denied { retry_after: Duration, blocked: bool },
}

#[derive(Clone, Debug, Default)]
pub struct Breaker {
    failures: u32,
    network_tier: usize,
    block_tier: usize,
    open_until: Option<Instant>,
    probe_in_flight: bool,
    blocked: bool,
    last_error_class: Option<ErrorClass>,
    last_error: Option<String>,
    last_success: Option<Instant>,
}

impl Breaker {
    pub fn state(&self, now: Instant) -> BreakerState {
        match self.open_until {
            Some(until) if now < until => BreakerState::Open,
            Some(_) => BreakerState::HalfOpen,
            None => BreakerState::Closed,
        }
    }

    pub fn retry_after(&self, now: Instant) -> Option<Duration> {
        self.open_until
            .and_then(|until| until.checked_duration_since(now))
            .filter(|duration| !duration.is_zero())
    }

    pub fn admit(&mut self, now: Instant) -> Admission {
        if let Some(until) = self.open_until {
            if now < until {
                return Admission::Denied {
                    retry_after: until - now,
                    blocked: self.blocked,
                };
            }
            if self.probe_in_flight {
                return Admission::Denied {
                    retry_after: Duration::ZERO,
                    blocked: self.blocked,
                };
            }
            self.probe_in_flight = true;
            return Admission::Allowed { probe: true };
        }
        Admission::Allowed { probe: false }
    }

    pub fn record_success(&mut self, now: Instant) {
        self.failures = 0;
        self.network_tier = 0;
        self.block_tier = 0;
        self.open_until = None;
        self.probe_in_flight = false;
        self.blocked = false;
        self.last_success = Some(now);
        self.last_error = None;
        self.last_error_class = None;
    }

    pub fn record_failure(&mut self, class: ErrorClass, message: &str, now: Instant) {
        self.last_error_class = Some(class);
        self.last_error = Some(sanitize_error_message(message));
        match class {
            ErrorClass::Auth | ErrorClass::Permanent => {
                self.probe_in_flight = false;
                if matches!(self.open_until, Some(until) if now >= until) {
                    self.open_until = None;
                }
            }
            ErrorClass::Blocked => {
                let index = self.block_tier.min(BLOCK_COOLDOWNS.len() - 1);
                let cooldown = BLOCK_COOLDOWNS[index];
                self.block_tier = (self.block_tier + 1).min(BLOCK_COOLDOWNS.len());
                self.blocked = true;
                self.open_until = Some(now + cooldown);
                self.probe_in_flight = false;
            }
            ErrorClass::Transient | ErrorClass::Network => {
                self.failures = self.failures.saturating_add(1);
                if self.probe_in_flight || self.failures >= NETWORK_FAILURE_THRESHOLD {
                    let index = self.network_tier.min(NETWORK_COOLDOWNS.len() - 1);
                    let cooldown = NETWORK_COOLDOWNS[index];
                    self.network_tier = (self.network_tier + 1).min(NETWORK_COOLDOWNS.len());
                    self.open_until = Some(now + cooldown);
                    self.probe_in_flight = false;
                }
            }
        }
    }

    pub fn reset(&mut self) {
        *self = Self::default();
    }

    pub fn status(&self, source: &str, now: Instant) -> SourceStatus {
        let state = self.state(now);
        SourceStatus {
            source: source.to_string(),
            state,
            blocked: self.blocked,
            consecutive_failures: self.failures,
            retry_after_ms: self.retry_after(now).map(|duration| {
                u64::try_from(duration.as_millis()).unwrap_or(u64::MAX)
            }),
            last_error_class: self.last_error_class,
            last_error: self.last_error.clone(),
            last_success_age_ms: self
                .last_success
                .and_then(|at| now.checked_duration_since(at))
                .map(|duration| u64::try_from(duration.as_millis()).unwrap_or(u64::MAX)),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceStatus {
    pub source: String,
    pub state: BreakerState,
    pub blocked: bool,
    pub consecutive_failures: u32,
    pub retry_after_ms: Option<u64>,
    pub last_error_class: Option<ErrorClass>,
    pub last_error: Option<String>,
    pub last_success_age_ms: Option<u64>,
}

static BREAKERS: LazyLock<Mutex<HashMap<String, Breaker>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

fn with_breaker<T>(source: &str, f: impl FnOnce(&mut Breaker) -> T) -> T {
    let mut map = BREAKERS
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let breaker = map.entry(source.to_string()).or_default();
    let result = f(breaker);
    drop(map);
    result
}

fn denied_message(source: &str, retry_after: Duration, blocked: bool) -> String {
    let seconds = retry_after.as_secs().max(1);
    if blocked {
        format!("blocked: {source} paused after anti-bot protection (retry in {seconds}s)")
    } else {
        format!("{source} temporarily unavailable after repeated failures (retry in {seconds}s)")
    }
}

pub fn source_status(source: &str) -> SourceStatus {
    let now = Instant::now();
    with_breaker(source, |breaker| breaker.status(source, now))
}

pub fn all_source_statuses() -> Vec<SourceStatus> {
    KNOWN_SOURCES
        .iter()
        .map(|source| source_status(source))
        .collect()
}

pub fn reset_source(source: &str) {
    with_breaker(source, Breaker::reset);
}

pub async fn run_source<T, F, Fut>(source: &str, operation: F) -> Result<T, String>
where
    F: FnOnce() -> Fut,
    Fut: Future<Output = Result<T, ScraperError>>,
{
    let admission = with_breaker(source, |breaker| breaker.admit(Instant::now()));
    if let Admission::Denied {
        retry_after,
        blocked,
    } = admission
    {
        return Err(denied_message(source, retry_after, blocked));
    }
    let result = operation().await;
    let now = Instant::now();
    with_breaker(source, |breaker| match &result {
        Ok(_) => breaker.record_success(now),
        Err(error) => breaker.record_failure(error.class, &error.message, now),
    });
    result.map_err(|error| error.surface())
}

pub async fn retry_scraper<T, F, Fut>(max_attempts: u32, mut operation: F) -> Result<T, ScraperError>
where
    F: FnMut() -> Fut,
    Fut: Future<Output = Result<T, ScraperError>>,
{
    let mut attempt = 0;
    loop {
        if attempt > 0 {
            tokio::time::sleep(Duration::from_secs(2 * u64::from(attempt))).await;
        }
        match operation().await {
            Ok(value) => return Ok(value),
            Err(error) if error.retryable && attempt + 1 < max_attempts => {
                attempt += 1;
            }
            Err(error) => return Err(error),
        }
    }
}

#[tauri::command]
pub fn scraper_source_statuses() -> Vec<SourceStatus> {
    all_source_statuses()
}

#[tauri::command]
pub fn scraper_reset_source(source: String) -> Result<SourceStatus, String> {
    if !KNOWN_SOURCES.contains(&source.as_str()) {
        return Err(format!("Unknown source: {source}"));
    }
    reset_source(&source);
    Ok(source_status(&source))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> Instant {
        Instant::now()
    }

    #[test]
    fn three_network_failures_open_with_escalating_cooldowns() {
        let now = base();
        let mut breaker = Breaker::default();
        assert_eq!(breaker.admit(now), Admission::Allowed { probe: false });
        breaker.record_failure(ErrorClass::Network, "timeout", now);
        breaker.record_failure(ErrorClass::Network, "timeout", now);
        assert_eq!(breaker.state(now), BreakerState::Closed);
        assert_eq!(breaker.admit(now), Admission::Allowed { probe: false });
        breaker.record_failure(ErrorClass::Network, "timeout", now);
        assert_eq!(breaker.state(now), BreakerState::Open);
        assert_eq!(breaker.retry_after(now), Some(Duration::from_secs(120)));
        assert!(matches!(
            breaker.admit(now + Duration::from_secs(60)),
            Admission::Denied { blocked: false, .. }
        ));

        let after_first = now + Duration::from_secs(121);
        assert_eq!(
            breaker.admit(after_first),
            Admission::Allowed { probe: true }
        );
        assert!(matches!(
            breaker.admit(after_first),
            Admission::Denied { .. }
        ));
        breaker.record_failure(ErrorClass::Network, "timeout", after_first);
        assert_eq!(
            breaker.retry_after(after_first),
            Some(Duration::from_secs(600))
        );

        let after_second = after_first + Duration::from_secs(601);
        assert_eq!(
            breaker.admit(after_second),
            Admission::Allowed { probe: true }
        );
        breaker.record_failure(ErrorClass::Transient, "503", after_second);
        assert_eq!(
            breaker.retry_after(after_second),
            Some(Duration::from_mins(30))
        );

        let after_third = after_second + Duration::from_secs(1801);
        assert_eq!(
            breaker.admit(after_third),
            Admission::Allowed { probe: true }
        );
        breaker.record_failure(ErrorClass::Network, "timeout", after_third);
        assert_eq!(
            breaker.retry_after(after_third),
            Some(Duration::from_mins(30))
        );
    }

    #[test]
    fn half_open_probe_success_closes_and_resets_tiers() {
        let now = base();
        let mut breaker = Breaker::default();
        for _ in 0..3 {
            breaker.record_failure(ErrorClass::Network, "timeout", now);
        }
        let later = now + Duration::from_secs(121);
        assert_eq!(breaker.admit(later), Admission::Allowed { probe: true });
        breaker.record_success(later);
        assert_eq!(breaker.state(later), BreakerState::Closed);
        assert_eq!(breaker.admit(later), Admission::Allowed { probe: false });
        breaker.record_failure(ErrorClass::Network, "timeout", later);
        breaker.record_failure(ErrorClass::Network, "timeout", later);
        assert_eq!(breaker.state(later), BreakerState::Closed);
    }

    #[test]
    fn blocked_failures_open_immediately_and_escalate() {
        let now = base();
        let mut breaker = Breaker::default();
        breaker.record_failure(ErrorClass::Blocked, "blocked: challenge", now);
        assert_eq!(breaker.state(now), BreakerState::Open);
        assert_eq!(breaker.retry_after(now), Some(Duration::from_secs(600)));
        let later = now + Duration::from_secs(601);
        assert_eq!(breaker.admit(later), Admission::Allowed { probe: true });
        breaker.record_failure(ErrorClass::Blocked, "blocked: challenge", later);
        assert_eq!(breaker.retry_after(later), Some(Duration::from_mins(30)));
        let status = breaker.status("rutracker", later);
        assert!(status.blocked);
        assert_eq!(status.last_error_class, Some(ErrorClass::Blocked));
    }

    #[test]
    fn permanent_and_auth_failures_do_not_open_the_circuit() {
        let now = base();
        let mut breaker = Breaker::default();
        for _ in 0..5 {
            breaker.record_failure(ErrorClass::Auth, "login required", now);
            breaker.record_failure(ErrorClass::Permanent, "malformed page", now);
        }
        assert_eq!(breaker.state(now), BreakerState::Closed);
        breaker.record_failure(ErrorClass::Network, "timeout", now);
        breaker.record_failure(ErrorClass::Network, "timeout", now);
        breaker.record_failure(ErrorClass::Network, "timeout", now);
        let later = now + Duration::from_secs(121);
        assert_eq!(breaker.admit(later), Admission::Allowed { probe: true });
        breaker.record_failure(ErrorClass::Permanent, "malformed page", later);
        assert_eq!(breaker.state(later), BreakerState::Closed);
        assert_eq!(breaker.admit(later), Admission::Allowed { probe: false });
    }

    #[test]
    fn sanitize_strips_url_credentials_and_paths() {
        let raw = "error sending request for url (https://user:secret@proxy.example:8443/path?token=abc): proxy connect failed";
        let clean = sanitize_error_message(raw);
        assert!(!clean.contains("secret"));
        assert!(!clean.contains("token"));
        assert!(!clean.contains("https://"));
        assert!(clean.contains("proxy.example:8443"));
    }

    #[test]
    fn sanitize_collapses_and_truncates_long_messages() {
        let raw = format!("{}\n\n  end", "x".repeat(MAX_MESSAGE_CHARS + 20));
        let clean = sanitize_error_message(&raw);
        assert_eq!(clean.chars().count(), MAX_MESSAGE_CHARS + 1);
        assert!(clean.ends_with('…'));
    }

    #[test]
    fn blocked_errors_keep_the_prefix_contract() {
        let error = ScraperError::blocked("Cloudflare challenge on nyaa.si");
        assert_eq!(error.surface(), "blocked: Cloudflare challenge on nyaa.si");
        let plain = ScraperError::new(ErrorClass::Blocked, "challenge", false);
        assert!(plain.surface().starts_with("blocked: "));
    }

    #[test]
    fn html_shape_classification_separates_login_malformed_and_valid() {
        let login = r#"<form action="login.php"><input name="login_username"><input name="login_password"></form>"#;
        assert_eq!(classify_html_page(login), PageShape::Login);
        assert_eq!(classify_html_page("short"), PageShape::Malformed);
        assert_eq!(
            classify_html_page("<html><body><table><tr><td>topic</td></tr></table></body></html>"),
            PageShape::Valid
        );
    }

    #[test]
    fn mixed_transient_and_network_failures_open_circuit() {
        let now = base();
        let mut breaker = Breaker::default();
        breaker.record_failure(ErrorClass::Transient, "http 503", now);
        breaker.record_failure(ErrorClass::Network, "timeout", now);
        breaker.record_failure(ErrorClass::Network, "timeout", now);
        assert_eq!(breaker.state(now), BreakerState::Open);
    }
}
