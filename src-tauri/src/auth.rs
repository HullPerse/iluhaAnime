use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::Manager;

use base64::Engine;

use crate::bencode::{extract_announce_url, extract_info_hash, extract_torrent_name};
use crate::errors::AppResult;
use crate::scrapers::clients::acquire_scraper_slot;
use crate::scrapers::{
    build_nekobt_client, build_no_redirect_client, build_rutracker_client,
    build_rutracker_client_with_ua, cookies_to_header, decode_windows_1251,
    extract_cookies_from_headers, resolve_proxy, url_encode,
};

const KEYRING_SERVICE: &str = "iluhaAnime";

// Development and E2E builds isolate credentials per identifier. An optimized
// E2E build must use the same isolated service as the debug harness.
static KEYRING_SERVICE_OVERRIDE: std::sync::OnceLock<String> = std::sync::OnceLock::new();

pub fn init_keyring_service(app_handle: &tauri::AppHandle) {
    let service = keyring_service_for(&app_handle.config().identifier, cfg!(debug_assertions));
    let _ = KEYRING_SERVICE_OVERRIDE.set(service);
}

fn keyring_service_for(identifier: &str, debug: bool) -> String {
    if debug || crate::startup::is_e2e_profile(identifier) {
        format!("iluhaAnime.{identifier}")
    } else {
        KEYRING_SERVICE.to_string()
    }
}

fn current_keyring_service() -> String {
    KEYRING_SERVICE_OVERRIDE
        .get()
        .cloned()
        .unwrap_or_else(|| KEYRING_SERVICE.to_string())
}

#[cfg(test)]
pub fn set_keyring_service_for_tests(service: &str) {
    let _ = KEYRING_SERVICE_OVERRIDE.set(service.to_owned());
}

const RUTRACKER_CREDENTIAL: &str = "rutracker.cookies";
const RUTRACKER_USER_AGENT: &str = "rutracker.user_agent";
const NEKOBT_CREDENTIAL: &str = "nekobt.api_key";
const RUTRACKER_WEBVIEW_LABEL: &str = "rutracker-login";
const ERAI_CREDENTIAL: &str = "erai-raws.cookies";
const ERAI_WEBVIEW_LABEL: &str = "erai-raws-login";
const ANIMELIB_WEBVIEW_LABEL: &str = "animelib-login";
const ASURASCANSMY_CREDENTIAL: &str = "asurascansmy.session";
const ASURASCANSMY_WEBVIEW_LABEL: &str = "asurascansmy-login";
const ASURASCANSMY_WEB_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36";

#[cfg(target_os = "windows")]
static RUTRACKER_BROWSER_REQUEST_ID: AtomicU64 = AtomicU64::new(1);

#[cfg(target_os = "windows")]
static RUTRACKER_WEBVIEW_PROXY: Mutex<Option<String>> = Mutex::new(None);

#[cfg(target_os = "windows")]
static ERAI_WEBVIEW_PROXY: Mutex<Option<String>> = Mutex::new(None);

#[cfg(target_os = "windows")]
static ANIMELIB_WEBVIEW_PROXY: Mutex<Option<String>> = Mutex::new(None);

#[cfg(target_os = "windows")]
static ASURASCANS_MY_WEBVIEW_PROXY: Mutex<Option<String>> = Mutex::new(None);

#[cfg(target_os = "windows")]
static WEBVIEW_PROXY_AUTH_GENERATIONS: std::sync::LazyLock<Mutex<HashMap<String, u64>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

#[cfg(target_os = "windows")]
type BasicAuthHandler =
    webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2BasicAuthenticationRequestedEventHandler;

#[cfg(target_os = "windows")]
use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_10;

#[cfg(target_os = "windows")]
struct ProxyAuthCredentials {
    username: String,
    password: String,
}

#[cfg(target_os = "windows")]
type ProxyAuthSecrets = std::sync::Arc<Mutex<Option<ProxyAuthCredentials>>>;

#[cfg(target_os = "windows")]
struct WebviewProxyAuthRegistration {
    generation: u64,
    label: String,
    token: i64,
    handler: BasicAuthHandler,
    secrets: ProxyAuthSecrets,
    source: Option<ICoreWebView2_10>,
}

#[cfg(target_os = "windows")]
thread_local! {
    static WEBVIEW_PROXY_AUTH: std::cell::RefCell<HashMap<u64, WebviewProxyAuthRegistration>> =
        std::cell::RefCell::new(HashMap::new());
}

#[derive(Debug)]
pub struct RutrackerBrowserResponse {
    pub status: u16,
    pub body: Vec<u8>,
}

pub fn save_secret(account: &str, value: &str) -> AppResult<()> {
    let entry = keyring::Entry::new(&current_keyring_service(), account)?;
    entry.set_password(value)?;
    Ok(())
}

pub fn load_secret(account: &str) -> AppResult<String> {
    let entry = keyring::Entry::new(&current_keyring_service(), account)?;
    Ok(entry.get_password()?)
}

pub fn delete_secret(account: &str) {
    if let Ok(entry) = keyring::Entry::new(&current_keyring_service(), account) {
        let _ = entry.delete_credential();
    }
}

#[derive(Clone, Default, serde::Deserialize, serde::Serialize)]
pub struct AsurascansmySession {
    pub token: String,
    #[serde(default)]
    pub cookies: HashMap<String, String>,
    #[serde(default)]
    pub user_agent: String,
}

pub fn load_asurascansmy_session() -> Option<AsurascansmySession> {
    let entry = keyring::Entry::new(&current_keyring_service(), ASURASCANSMY_CREDENTIAL).ok()?;
    let bytes = entry.get_secret().ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn save_asurascansmy_session(session: &AsurascansmySession) -> Result<(), String> {
    let entry = keyring::Entry::new(&current_keyring_service(), ASURASCANSMY_CREDENTIAL)
        .map_err(|_| "session_failed".to_string())?;
    let bytes = serde_json::to_vec(session).map_err(|_| "session_failed".to_string())?;
    entry
        .set_secret(&bytes)
        .map_err(|_| "session_failed".to_string())
}

async fn validate_asurascansmy_token(token: &str, proxy: Option<&str>) -> Result<bool, String> {
    let client = crate::scrapers::build_client(proxy)?;
    let response = client
        .get("https://api.asurascans.my/v2/bookmarks")
        .header("Authorization", format!("Bearer {token}"))
        .header("User-Agent", ASURASCANSMY_WEB_UA)
        .header("Referer", "https://asurascans.my/")
        .send()
        .await
        .map_err(|error| format!("network: {error}"))?;
    match response.status().as_u16() {
        200..=299 => Ok(true),
        401 | 403 => Ok(false),
        status => Err(format!("HTTP {status}")),
    }
}

fn rutracker_cookie_path(app_handle: &tauri::AppHandle) -> PathBuf {
    let dir = app_handle.path().app_data_dir().unwrap_or_else(|e| {
        eprintln!("Failed to get app data dir: {e}");
        PathBuf::from(".")
    });
    dir.join("rutracker_cookies.json")
}

fn save_rutracker_cookies(
    app_handle: &tauri::AppHandle,
    cookies: &HashMap<String, String>,
) -> Result<(), String> {
    let entry = keyring::Entry::new(&current_keyring_service(), RUTRACKER_CREDENTIAL)
        .map_err(|_| "session_failed".to_string())?;
    write_rutracker_cookie_credential(&entry, cookies).map_err(|_| "session_failed".to_string())?;
    let _ = fs::remove_file(rutracker_cookie_path(app_handle));
    Ok(())
}

fn write_rutracker_cookie_credential(
    entry: &keyring::Entry,
    cookies: &HashMap<String, String>,
) -> AppResult<()> {
    // Windows stores set_password as UTF-16, which can exceed the credential size limit.
    entry.set_secret(&serde_json::to_vec(cookies)?)?;
    Ok(())
}

fn read_rutracker_cookie_credential(entry: &keyring::Entry) -> Option<HashMap<String, String>> {
    let bytes = entry.get_secret().ok()?;
    serde_json::from_slice(&bytes).ok().or_else(|| {
        let legacy = entry.get_password().ok()?;
        serde_json::from_str(&legacy).ok()
    })
}

pub fn save_rutracker_user_agent(_app_handle: &tauri::AppHandle, user_agent: &str) {
    let trimmed = user_agent.trim();
    if !trimmed.is_empty() {
        let _ = save_secret(RUTRACKER_USER_AGENT, trimmed);
    }
}

pub fn load_rutracker_user_agent(_app_handle: &tauri::AppHandle) -> Option<String> {
    load_secret(RUTRACKER_USER_AGENT)
        .ok()
        .filter(|value| !value.trim().is_empty())
}

pub fn load_rutracker_cookies(app_handle: &tauri::AppHandle) -> HashMap<String, String> {
    if let Ok(entry) = keyring::Entry::new(&current_keyring_service(), RUTRACKER_CREDENTIAL) {
        if let Some(cookies) = read_rutracker_cookie_credential(&entry) {
            return cookies;
        }
    }

    let path = rutracker_cookie_path(app_handle);
    let Ok(json) = fs::read_to_string(&path) else {
        return HashMap::new();
    };
    let cookies: HashMap<String, String> = serde_json::from_str(&json).unwrap_or_default();
    if !cookies.is_empty() && save_rutracker_cookies(app_handle, &cookies).is_ok() {
        tracing::info!("migrated Rutracker credentials to the OS credential store");
    }
    cookies
}

const MAX_AUTH_RESPONSE_BYTES: usize = 2 * 1024 * 1024;
#[cfg(target_os = "windows")]
const MAX_BROWSER_RESPONSE_BYTES: usize = 8 * 1024 * 1024;

fn decode_page(bytes: &[u8]) -> String {
    std::str::from_utf8(bytes).map_or_else(|_| decode_windows_1251(bytes), ToString::to_string)
}

fn detect_challenge(text: &str) -> Option<&'static str> {
    const MARKERS: &[(&str, &str)] = &[
        ("ddos-guard", "anti-bot challenge (DDoS-Guard)"),
        ("cf-chl", "anti-bot challenge (Cloudflare)"),
        ("just a moment", "anti-bot challenge"),
        ("проверка соединения", "anti-bot challenge"),
        ("доступ ограничен", "access blocked"),
        ("captcha", "captcha"),
    ];
    let lower = text.to_lowercase();
    for (marker, label) in MARKERS {
        if lower.contains(marker) {
            return Some(label);
        }
    }
    None
}

fn session_is_logged_in(text: &str) -> bool {
    if detect_challenge(text).is_some() {
        return false;
    }

    text.contains("profile.php?mode=viewprofile")
        || (text.contains("logout") || text.contains("Выход") || text.contains("выход"))
}

async fn read_body_limited(resp: reqwest::Response) -> Result<Vec<u8>, String> {
    use futures::StreamExt;
    let mut body = Vec::with_capacity(8 * 1024);
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| format!("Read error: {e}"))?;
        if body.len().saturating_add(chunk.len()) > MAX_AUTH_RESPONSE_BYTES {
            break;
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

fn parse_netscape_cookie_line(line: &str) -> Option<HashMap<String, String>> {
    let mut fields = line.split('\t');
    let domain = fields.next()?;
    let domain = domain.strip_prefix("#HttpOnly_").unwrap_or(domain).trim();
    if domain.is_empty()
        || domain.starts_with('#')
        || domain.contains('=')
        || domain.contains(' ')
        || domain.contains(';')
    {
        return None;
    }
    let _include_subdomains = fields.next()?;
    let _path = fields.next()?;
    let _secure = fields.next()?;
    let _expiry = fields.next()?;
    let name = fields.next()?.trim();
    let value = fields.next()?.trim();
    if name.is_empty() || value.is_empty() {
        return None;
    }
    let mut map = HashMap::new();
    map.insert(name.to_string(), value.to_string());
    Some(map)
}

fn parse_cookie_input(input: &str) -> Result<HashMap<String, String>, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("cookies_parse".to_string());
    }

    if trimmed.starts_with('{') {
        let value: serde_json::Value =
            serde_json::from_str(trimmed).map_err(|_| "cookies_parse".to_string())?;
        let obj = value
            .as_object()
            .ok_or_else(|| "cookies_parse".to_string())?;
        let mut map = HashMap::new();
        for (key, value) in obj {
            if let Some(text) = value.as_str() {
                map.insert(key.clone(), text.to_string());
            }
        }
        return Ok(map);
    }

    let mut map = HashMap::new();
    for raw_line in trimmed.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(netscape) = parse_netscape_cookie_line(line) {
            map.extend(netscape);
            continue;
        }
        for raw_part in line.split(';') {
            let part = raw_part.trim().trim_matches('"').trim();
            if part.is_empty() {
                continue;
            }
            if let Some(eq) = part.find('=') {
                let key = part[..eq].trim();
                let value = part[eq + 1..].trim();
                if !key.is_empty() && !value.is_empty() {
                    map.insert(key.to_string(), value.to_string());
                }
            }
        }
    }
    Ok(map)
}

fn nekobt_api_key_path(app_handle: &tauri::AppHandle) -> PathBuf {
    let dir = app_handle.path().app_data_dir().unwrap_or_else(|e| {
        eprintln!("Failed to get app data dir: {e}");
        PathBuf::from(".")
    });
    dir.join("nekobt_key.json")
}

fn save_nekobt_api_key(app_handle: &tauri::AppHandle, key: &str) -> Result<(), String> {
    let path = nekobt_api_key_path(app_handle);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create dir: {e}"))?;
    }
    save_secret(NEKOBT_CREDENTIAL, key).map_err(|error| error.to_string())?;
    let _ = fs::remove_file(path);
    Ok(())
}

pub fn load_nekobt_api_key(app_handle: &tauri::AppHandle) -> String {
    if let Ok(key) = load_secret(NEKOBT_CREDENTIAL) {
        return key;
    }

    let path = nekobt_api_key_path(app_handle);
    let key = fs::read_to_string(&path).unwrap_or_default();
    if !key.trim().is_empty() && save_secret(NEKOBT_CREDENTIAL, key.trim()).is_ok() {
        let _ = fs::remove_file(path);
        tracing::info!("migrated nekoBT credentials to the OS credential store");
    }
    key
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn rutracker_login(
    app_handle: tauri::AppHandle,
    username: String,
    password: String,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let no_redirect = build_no_redirect_client(proxy.as_deref())?;
    let client = build_rutracker_client(proxy.as_deref())?;
    let mut cookies = HashMap::new();

    let init_resp = no_redirect
        .get("https://rutracker.org/forum/index.php")
        .send()
        .await
        .map_err(|e| format!("network: {e}"))?;

    extract_cookies_from_headers(init_resp.headers(), &mut cookies);

    if init_resp.status() == reqwest::StatusCode::FOUND
        || init_resp.status() == reqwest::StatusCode::MOVED_PERMANENTLY
    {
        let redirected = no_redirect
            .get("https://rutracker.org/forum/index.php")
            .header("Cookie", cookies_to_header(&cookies))
            .send()
            .await
            .map_err(|e| format!("network: {e}"))?;
        extract_cookies_from_headers(redirected.headers(), &mut cookies);
    }

    if init_resp.status().is_client_error() || init_resp.status().is_server_error() {
        let init_status = init_resp.status();
        let bytes = read_body_limited(init_resp).await?;
        let text = decode_page(&bytes);
        if let Some(label) = detect_challenge(&text) {
            return Err(format!("blocked: {label}"));
        }
        return Err(format!("login_failed: HTTP {init_status}"));
    }

    let login_resp = no_redirect
        .post("https://rutracker.org/forum/login.php")
        .header("Cookie", cookies_to_header(&cookies))
        .header("Referer", "https://rutracker.org/forum/index.php")
        .header("Origin", "https://rutracker.org")
        .form(&[
            ("login_username", username.as_str()),
            ("login_password", password.as_str()),
            ("login", "Вход"),
            ("redirect", "index.php"),
        ])
        .send()
        .await
        .map_err(|e| format!("network: {e}"))?;

    let status = login_resp.status();
    extract_cookies_from_headers(login_resp.headers(), &mut cookies);

    if status != reqwest::StatusCode::FOUND && status != reqwest::StatusCode::MOVED_PERMANENTLY {
        let bytes = read_body_limited(login_resp).await?;
        let text = decode_page(&bytes);
        if let Some(label) = detect_challenge(&text) {
            return Err(format!("blocked: {label}"));
        }
        if text.contains("login_username")
            || text.contains("login-form-full")
            || text.contains("Неверное имя")
        {
            return Err("wrong_credentials".to_string());
        }
        return Err(format!("login_failed: HTTP {status}"));
    }

    let post_login = no_redirect
        .get("https://rutracker.org/forum/index.php")
        .header("Cookie", cookies_to_header(&cookies))
        .send()
        .await
        .map_err(|e| format!("network: {e}"))?;
    extract_cookies_from_headers(post_login.headers(), &mut cookies);

    if post_login.status() == reqwest::StatusCode::FOUND
        || post_login.status() == reqwest::StatusCode::MOVED_PERMANENTLY
    {
        let final_resp = client
            .get("https://rutracker.org/forum/index.php")
            .header("Cookie", cookies_to_header(&cookies))
            .send()
            .await
            .map_err(|e| format!("network: {e}"))?;
        extract_cookies_from_headers(final_resp.headers(), &mut cookies);
    }

    let check_resp = client
        .get("https://rutracker.org/forum/index.php")
        .header("Cookie", cookies_to_header(&cookies))
        .send()
        .await
        .map_err(|e| format!("network: {e}"))?;
    let check_status = check_resp.status();
    let bytes = read_body_limited(check_resp).await?;
    let text = decode_page(&bytes);
    if let Some(label) = detect_challenge(&text) {
        return Err(format!("blocked: {label}"));
    }
    if !check_status.is_success() || !session_is_logged_in(&text) {
        return Err("session_failed".to_string());
    }

    save_rutracker_cookies(&app_handle, &cookies)?;

    Ok("ok".to_string())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn check_rutracker_session(
    app_handle: tauri::AppHandle,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<bool, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let cookies = load_rutracker_cookies(&app_handle);
    if cookies.is_empty() {
        return Ok(false);
    }
    if proxy.is_none() {
        if let Some(response) =
            rutracker_browser_fetch(&app_handle, "https://rutracker.org/forum/index.php").await?
        {
            if !(200..300).contains(&response.status) {
                return Ok(false);
            }
            return Ok(session_is_logged_in(&decode_page(&response.body)));
        }
    }
    let client = build_rutracker_client(proxy.as_deref())?;
    let resp = client
        .get("https://rutracker.org/forum/index.php")
        .header("Cookie", cookies_to_header(&cookies))
        .send()
        .await
        .map_err(|e| {
            tracing::warn!("rutracker session check failed: {e}");
            format!("Connection failed: {e}")
        })?;

    let bytes = resp.bytes().await.map_err(|e| format!("Read error: {e}"))?;
    let text = decode_page(&bytes);

    Ok(session_is_logged_in(&text))
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn rutracker_set_cookies(
    app_handle: tauri::AppHandle,
    cookies: String,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    let parsed = parse_cookie_input(&cookies)?;
    if parsed.is_empty() {
        return Err("cookies_parse".to_string());
    }
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let client = build_rutracker_client(proxy.as_deref())?;
    let resp = client
        .get("https://rutracker.org/forum/index.php")
        .header("Cookie", cookies_to_header(&parsed))
        .send()
        .await
        .map_err(|e| {
            tracing::warn!("rutracker cookie validation failed: {e}");
            format!("network: {e}")
        })?;

    let status = resp.status();
    if !status.is_success() {
        let bytes = read_body_limited(resp).await?;
        let text = decode_page(&bytes);
        if let Some(label) = detect_challenge(&text) {
            return Err(format!("blocked: {label}"));
        }
        return Err(format!("cookies_invalid: HTTP {status}"));
    }

    let bytes = read_body_limited(resp).await?;
    let text = decode_page(&bytes);
    if let Some(label) = detect_challenge(&text) {
        return Err(format!("blocked: {label}"));
    }
    if !session_is_logged_in(&text) {
        return Err("cookies_invalid".to_string());
    }

    save_rutracker_cookies(&app_handle, &parsed)?;
    Ok("ok".to_string())
}

#[cfg(target_os = "windows")]
struct WebviewProxy {
    builder_url: url::Url,
    username: Option<String>,
    password: Option<String>,
    marker: String,
}

/// Login windows use their own `WebView2` user data folder. A second webview
/// with different environment options (a proxy) cannot join the default
/// folder the main window already owns; `WebView2` answers `ERROR_INVALID_STATE`
/// (0x8007139F). One folder per login label keeps every flow independent.
#[cfg(target_os = "windows")]
fn login_webview_data_dir(app_handle: &tauri::AppHandle, label: &str) -> Result<PathBuf, String> {
    let base = app_handle
        .path()
        .app_data_dir()
        .map_err(|error| format!("app data dir: {error}"))?;
    let dir = base.join("webview-login").join(label);
    fs::create_dir_all(&dir).map_err(|error| format!("login webview dir: {error}"))?;
    Ok(dir)
}

#[cfg(target_os = "windows")]
fn credential_fingerprint(username: Option<&str>, password: Option<&str>) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in username
        .unwrap_or_default()
        .bytes()
        .chain(std::iter::once(0))
        .chain(password.unwrap_or_default().bytes())
    {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    hash
}

#[cfg(target_os = "windows")]
fn webview_proxy(proxy: Option<String>, source: &str) -> Result<Option<WebviewProxy>, String> {
    let Some(raw) = proxy else {
        return Ok(None);
    };
    let raw = raw.trim();
    if raw.is_empty() {
        return Ok(None);
    }
    let without_remote_dns = if raw.len() > "socks5h://".len()
        && raw[.."socks5h://".len()].eq_ignore_ascii_case("socks5h://")
    {
        format!("socks5://{}", &raw["socks5h://".len()..])
    } else {
        raw.to_string()
    };
    let mut parsed =
        url::Url::parse(&without_remote_dns).map_err(|e| format!("proxy_invalid: {e}"))?;
    let scheme = parsed.scheme().to_string();
    if scheme != "http" && scheme != "https" && scheme != "socks5" {
        return Err(format!(
            "proxy_invalid: the {source} proxy must be http://, https:// or socks5://"
        ));
    }
    let host = parsed.host_str().unwrap_or_default().to_string();
    if host.is_empty() {
        return Err(format!("proxy_invalid: the {source} proxy needs a host"));
    }
    let port = parsed.port().unwrap_or(match scheme.as_str() {
        "http" => 80,
        "https" => 443,
        _ => 1080,
    });
    let username = {
        let user = parsed.username();
        if user.is_empty() {
            None
        } else {
            Some(user.to_string())
        }
    };
    let password = parsed.password().map(str::to_string);
    if scheme == "socks5" && username.is_some() {
        return Err("proxy_socks5_auth_unsupported".to_string());
    }
    let _ = parsed.set_username("");
    let _ = parsed.set_password(None);
    let _ = parsed.set_port(Some(port));
    let marker = format!(
        "{scheme}://{host}:{port}#{:016x}",
        credential_fingerprint(username.as_deref(), password.as_deref())
    );
    Ok(Some(WebviewProxy {
        builder_url: parsed,
        username,
        password,
        marker,
    }))
}

#[cfg(target_os = "windows")]
fn next_proxy_auth_generation() -> u64 {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    NEXT.fetch_add(1, Ordering::Relaxed)
}

#[cfg(target_os = "windows")]
fn take_proxy_auth_generation(label: &str) -> Option<u64> {
    crate::sync_utils::lock_or_recover(&WEBVIEW_PROXY_AUTH_GENERATIONS, "proxy auth generations")
        .remove(label)
}

#[cfg(target_os = "windows")]
fn clear_proxy_auth_generation_if(label: &str, generation: u64) {
    let mut generations = crate::sync_utils::lock_or_recover(
        &WEBVIEW_PROXY_AUTH_GENERATIONS,
        "proxy auth generations",
    );
    if generations.get(label) == Some(&generation) {
        generations.remove(label);
    }
}

#[cfg(target_os = "windows")]
fn store_proxy_auth_registration(registration: WebviewProxyAuthRegistration) {
    let generation = registration.generation;
    WEBVIEW_PROXY_AUTH.with(|registrations| {
        registrations.borrow_mut().insert(generation, registration);
    });
}

#[cfg(target_os = "windows")]
fn take_proxy_auth_registration(generation: u64) -> Option<WebviewProxyAuthRegistration> {
    WEBVIEW_PROXY_AUTH.with(|registrations| registrations.borrow_mut().remove(&generation))
}

#[cfg(target_os = "windows")]
fn release_proxy_auth_registration<R>(
    registration: WebviewProxyAuthRegistration,
    unregister: impl FnOnce(i64) -> R,
) {
    let WebviewProxyAuthRegistration {
        generation,
        label,
        token,
        handler,
        secrets,
        source,
    } = registration;
    // Clear the captured credentials before trying to unregister so a failed
    // remove or a still-live WebView2 reference cannot keep them usable.
    let _ = crate::sync_utils::lock_or_recover(&secrets, "proxy auth secrets").take();
    if let Some(source) = source {
        // SAFETY: this is the event source that issued the token, retained and
        // used only on the owning WebView2 UI thread.
        let _ = unsafe { source.remove_BasicAuthenticationRequested(token) };
    } else {
        let _ = unregister(token);
    }
    // The COM reference owned by this registry is released after the
    // unregister attempt whether remove_BasicAuthenticationRequested succeeded
    // or failed; WebView2 releases its own reference when the event is removed
    // or the controller is destroyed.
    drop(handler);
    clear_proxy_auth_generation_if(&label, generation);
}

/// Releases every owned proxy-auth COM handler on the UI thread at process
/// exit, including handlers for login windows that were still open.
#[cfg(target_os = "windows")]
pub fn release_webview_proxy_auth_on_ui_thread() {
    let registrations: Vec<WebviewProxyAuthRegistration> = WEBVIEW_PROXY_AUTH.with(|stored| {
        stored
            .borrow_mut()
            .drain()
            .map(|(_, registration)| registration)
            .collect()
    });
    for registration in registrations {
        release_proxy_auth_registration(registration, |_| ());
    }
    crate::sync_utils::lock_or_recover(&WEBVIEW_PROXY_AUTH_GENERATIONS, "proxy auth generations")
        .clear();
}

#[cfg(target_os = "windows")]
fn cleanup_proxy_auth_generation<R>(
    label: &str,
    generation: u64,
    unregister: impl FnOnce(i64) -> R,
) {
    match take_proxy_auth_registration(generation) {
        Some(registration) => release_proxy_auth_registration(registration, unregister),
        None => clear_proxy_auth_generation_if(label, generation),
    }
}

#[cfg(target_os = "windows")]
async fn remove_webview_proxy_auth(window: &tauri::WebviewWindow) {
    let label = window.label().to_string();
    let Some(generation) = take_proxy_auth_generation(&label) else {
        return;
    };
    let (done_tx, done_rx) = tokio::sync::oneshot::channel::<()>();
    let scheduled = window.app_handle().run_on_main_thread(move || {
        cleanup_proxy_auth_generation(&label, generation, |_| ());
        let _ = done_tx.send(());
    });
    if scheduled.is_ok() {
        let _ = done_rx.await;
    }
}

#[cfg(target_os = "windows")]
async fn register_webview_proxy_auth(
    window: &tauri::WebviewWindow,
    username: String,
    password: String,
) -> Result<(), String> {
    use windows_core::Interface;

    let label = window.label().to_string();
    let generation = next_proxy_auth_generation();
    {
        let listener_label = label.clone();
        window.on_window_event(move |event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                // Tauri delivers Destroyed on the UI thread where the COM
                // registration is stored.
                cleanup_proxy_auth_generation(&listener_label, generation, |_| ());
            }
        });
    }
    let (setup_tx, setup_rx) = tokio::sync::oneshot::channel::<Result<(), String>>();
    window
        .as_ref()
        .with_webview(move |platform| {
            let result = (|| -> Result<(), String> {
                let controller = platform.controller();
                // SAFETY: with_webview runs this callback on the live WebView2 UI thread.
                let core = unsafe { controller.CoreWebView2() }
                    .map_err(|e| format!("CoreWebView2: {e}"))?;
                let core: ICoreWebView2_10 = core.cast().map_err(|e| format!("cast: {e}"))?;
                if let Some(previous) = take_proxy_auth_generation(&label) {
                    cleanup_proxy_auth_generation(&label, previous, |_| ());
                }
                let secrets: ProxyAuthSecrets =
                    std::sync::Arc::new(Mutex::new(Some(ProxyAuthCredentials {
                        username,
                        password,
                    })));
                let handler_secrets = std::sync::Arc::clone(&secrets);
                let handler = webview2_com::BasicAuthenticationRequestedEventHandler::create(
                    Box::new(move |_sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let credentials = {
                            let guard = crate::sync_utils::lock_or_recover(
                                &handler_secrets,
                                "proxy auth secrets",
                            );
                            let cloned = guard.as_ref().map(|credentials| {
                                (credentials.username.clone(), credentials.password.clone())
                            });
                            drop(guard);
                            cloned
                        };
                        let Some((username, password)) = credentials else {
                            return Ok(());
                        };
                        // SAFETY: args is a COM event payload owned by the active handler.
                        let Ok(response) = (unsafe { args.Response() }) else {
                            return Ok(());
                        };
                        let user_wide: Vec<u16> =
                            username.encode_utf16().chain(std::iter::once(0)).collect();
                        let pass_wide: Vec<u16> =
                            password.encode_utf16().chain(std::iter::once(0)).collect();
                        // SAFETY: both UTF-16 buffers stay alive until the COM calls return.
                        unsafe {
                            let _ = response
                                .SetUserName(windows_core::PCWSTR::from_raw(user_wide.as_ptr()));
                            let _ = response
                                .SetPassword(windows_core::PCWSTR::from_raw(pass_wide.as_ptr()));
                        }
                        Ok(())
                    }),
                );
                let mut token: i64 = 0;
                // SAFETY: WebView2 AddRefs the handler while the token is
                // registered. The owned interface reference stays in the
                // registry and is dropped after the unregister attempt or when
                // the window is destroyed.
                unsafe { core.add_BasicAuthenticationRequested(&handler, &raw mut token) }
                    .map_err(|e| format!("proxy auth: {e}"))?;
                store_proxy_auth_registration(WebviewProxyAuthRegistration {
                    generation,
                    label: label.clone(),
                    token,
                    handler,
                    secrets,
                    source: Some(core),
                });
                crate::sync_utils::lock_or_recover(
                    &WEBVIEW_PROXY_AUTH_GENERATIONS,
                    "proxy auth generations",
                )
                .insert(label, generation);
                Ok(())
            })();
            let _ = setup_tx.send(result);
        })
        .map_err(|e| format!("with_webview: {e}"))?;

    setup_rx
        .await
        .map_err(|e| format!("proxy auth setup: {e}"))?
}

#[cfg(target_os = "windows")]
async fn ensure_webview_proxy_auth(
    window: &tauri::WebviewWindow,
    proxy: Option<&WebviewProxy>,
) -> Result<(), String> {
    let Some(proxy) = proxy.filter(|proxy| proxy.username.is_some()) else {
        return Ok(());
    };
    register_webview_proxy_auth(
        window,
        proxy.username.clone().unwrap_or_default(),
        proxy.password.clone().unwrap_or_default(),
    )
    .await
}

#[cfg(target_os = "windows")]
fn proxy_auth_is_registered(label: &str) -> bool {
    crate::sync_utils::lock_or_recover(&WEBVIEW_PROXY_AUTH_GENERATIONS, "proxy auth generations")
        .contains_key(label)
}

/// Reuses the existing registration when a login window is shown again.
/// Finish keeps the hidden window and its handler alive for later browser
/// navigation; this only re-registers if an earlier cleanup removed it.
#[cfg(target_os = "windows")]
async fn ensure_existing_webview_proxy_auth(
    window: &tauri::WebviewWindow,
    proxy: Option<&WebviewProxy>,
) -> Result<(), String> {
    let Some(proxy) = proxy.filter(|proxy| proxy.username.is_some()) else {
        return Ok(());
    };
    if proxy_auth_is_registered(window.label()) {
        return Ok(());
    }
    register_webview_proxy_auth(
        window,
        proxy.username.clone().unwrap_or_default(),
        proxy.password.clone().unwrap_or_default(),
    )
    .await
}

#[cfg(target_os = "windows")]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn rutracker_webview_login(
    app_handle: tauri::AppHandle,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;

    let webview_proxy = webview_proxy(resolve_proxy(proxy_url, proxyUrl), "rutracker")?;
    let wanted = webview_proxy.as_ref().map(|proxy| proxy.marker.clone());

    if let Some(window) = app_handle.get_webview_window(RUTRACKER_WEBVIEW_LABEL) {
        let current: Option<String> = RUTRACKER_WEBVIEW_PROXY
            .lock()
            .ok()
            .and_then(|stored| stored.clone());
        if current == wanted {
            ensure_existing_webview_proxy_auth(&window, webview_proxy.as_ref()).await?;
            let _ = window.show();
            let _ = window.set_focus();
            return Ok("ok".to_string());
        }
        remove_webview_proxy_auth(&window).await;
        let _ = window.close();
    }

    let url: url::Url = "https://rutracker.org/forum/index.php"
        .parse()
        .map_err(|e| format!("url: {e}"))?;
    let mut builder = tauri::WebviewWindowBuilder::new(
        &app_handle,
        RUTRACKER_WEBVIEW_LABEL,
        tauri::WebviewUrl::External(url),
    )
    .title("RuTracker.org - sign in")
    .inner_size(480.0, 760.0)
    .min_inner_size(360.0, 560.0);
    if let Some(proxy) = webview_proxy.as_ref() {
        builder = builder.proxy_url(proxy.builder_url.clone());
    }
    let window = builder
        .data_directory(login_webview_data_dir(
            &app_handle,
            RUTRACKER_WEBVIEW_LABEL,
        )?)
        .build()
        .map_err(|e| format!("webview_open: {e}"))?;

    ensure_webview_proxy_auth(&window, webview_proxy.as_ref()).await?;
    if let Some(proxy) = webview_proxy {
        if let Ok(mut stored) = RUTRACKER_WEBVIEW_PROXY.lock() {
            *stored = Some(proxy.marker);
        }
    } else if let Ok(mut stored) = RUTRACKER_WEBVIEW_PROXY.lock() {
        *stored = None;
    }
    Ok("ok".to_string())
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn rutracker_webview_login(
    _app_handle: tauri::AppHandle,
    _proxy_url: Option<String>,
    _proxyUrl: Option<String>,
) -> Result<String, String> {
    Err("In-app browser login is only available on Windows".to_string())
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub async fn rutracker_finish_webview_login(
    _app_handle: tauri::AppHandle,
) -> Result<String, String> {
    Err("In-app browser login is only available on Windows".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub async fn rutracker_finish_webview_login(
    app_handle: tauri::AppHandle,
) -> Result<String, String> {
    use tauri::Manager;

    let window = app_handle
        .get_webview_window(RUTRACKER_WEBVIEW_LABEL)
        .ok_or_else(|| "webview_not_found".to_string())?;
    let (cookies, user_agent) = harvest_webview_cookies(window.as_ref(), &["rutracker"])
        .await
        .map_err(|e| format!("webview_save: {e}"))?;
    if cookies.is_empty() {
        return Err("no_cookies".to_string());
    }
    if !cookies.contains_key("bb_session") {
        return Err("no_session".to_string());
    }
    save_rutracker_cookies(&app_handle, &cookies)?;
    save_rutracker_user_agent(&app_handle, &user_agent);
    // The hidden WebView stays alive for `rutracker_browser_fetch`, so keep
    // its owned proxy-auth handler until logout, window destruction, or exit.
    let _ = window.hide();
    Ok("ok".to_string())
}

#[cfg(target_os = "windows")]
pub async fn rutracker_browser_fetch(
    app_handle: &tauri::AppHandle,
    url: &str,
) -> Result<Option<RutrackerBrowserResponse>, String> {
    let Some(window) = app_handle.get_webview_window(RUTRACKER_WEBVIEW_LABEL) else {
        return Ok(None);
    };
    // Same throttle as the reqwest scrapers: the browser path used to bypass it.
    let _slot = acquire_scraper_slot().await?;

    let request_id = format!(
        "__iluha_rutracker_request_{}",
        RUTRACKER_BROWSER_REQUEST_ID.fetch_add(1, Ordering::Relaxed)
    );
    let request_key = serde_json::to_string(&request_id).map_err(|e| e.to_string())?;
    let request_url = serde_json::to_string(url).map_err(|e| e.to_string())?;
    let start_script = format!(
        r#"(() => {{
            const key = {request_key};
            const url = {request_url};
            window[key] = {{ pending: true }};
            fetch(url, {{ credentials: "include", cache: "no-store" }})
                .then(async (response) => {{
                    const bytes = new Uint8Array(await response.arrayBuffer());
                    let binary = "";
                    for (let offset = 0; offset < bytes.length; offset += 0x8000) {{
                        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
                    }}
                    window[key] = {{ status: response.status, body: btoa(binary) }};
                }})
                .catch((error) => {{
                    window[key] = {{ error: String(error) }};
                }});
            return true;
        }})()"#
    );
    eval_webview_script(&window, start_script).await?;

    // 30 seconds like the reqwest builders; the WebView fetch used to wait 90.
    for _ in 0..300 {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        let poll_script = format!(
            r"(() => {{
                const value = window[{request_key}];
                if (!value || value.pending) return null;
                delete window[{request_key}];
                return value;
            }})()"
        );
        let result = eval_webview_script(&window, poll_script).await?;
        let Some(value) = result else {
            continue;
        };
        if let Some(error) = value.get("error").and_then(serde_json::Value::as_str) {
            return Err(format!("browser request failed: {error}"));
        }
        let status = value
            .get("status")
            .and_then(serde_json::Value::as_u64)
            .ok_or_else(|| "browser response did not contain a status".to_string())?;
        let body = value
            .get("body")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| "browser response did not contain a body".to_string())?;
        let body = base64::engine::general_purpose::STANDARD
            .decode(body)
            .map_err(|e| format!("browser response decode failed: {e}"))?;
        if body.len() > MAX_BROWSER_RESPONSE_BYTES {
            return Err("Rutracker page is too large to display safely".to_string());
        }
        return Ok(Some(RutrackerBrowserResponse {
            status: status as u16,
            body,
        }));
    }

    Err("browser request timed out".to_string())
}

#[cfg(not(target_os = "windows"))]
pub async fn rutracker_browser_fetch(
    _app_handle: &tauri::AppHandle,
    _url: &str,
) -> Result<Option<RutrackerBrowserResponse>, String> {
    Ok(None)
}

#[cfg(target_os = "windows")]
async fn eval_webview_script(
    window: &tauri::WebviewWindow,
    script: String,
) -> Result<Option<serde_json::Value>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let tx = Mutex::new(Some(tx));
    window
        .eval_with_callback(script, move |result| {
            if let Ok(mut sender) = tx.lock() {
                if let Some(sender) = sender.take() {
                    let _ = sender.send(result);
                }
            }
        })
        .map_err(|e| format!("browser script: {e}"))?;
    let result = rx
        .await
        .map_err(|e| format!("browser script callback: {e}"))?;
    let value: serde_json::Value =
        serde_json::from_str(&result).map_err(|e| format!("browser script result: {e}"))?;
    if value.is_null() {
        Ok(None)
    } else {
        Ok(Some(value))
    }
}

#[cfg(target_os = "windows")]
async fn harvest_webview_cookies(
    webview: &tauri::Webview,
    domain_markers: &'static [&'static str],
) -> Result<(HashMap<String, String>, String), String> {
    harvest_webview_cookies_for(
        webview,
        &["", "https://rutracker.org/forum/"],
        domain_markers,
    )
    .await
}

#[cfg(target_os = "windows")]
#[allow(clippy::too_many_lines)]
async fn harvest_webview_cookies_for(
    webview: &tauri::Webview,
    uris: &'static [&'static str],
    domain_markers: &'static [&'static str],
) -> Result<(HashMap<String, String>, String), String> {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_2;
    use windows_core::Interface;

    type HarvestResult = Result<Vec<(String, String)>, String>;
    let (setup_tx, setup_rx) = tokio::sync::oneshot::channel::<
        Result<(String, Vec<tokio::sync::oneshot::Receiver<HarvestResult>>), String>,
    >();

    webview
        .with_webview(move |platform| {
            let result = (|| -> Result<(String, Vec<tokio::sync::oneshot::Receiver<HarvestResult>>), String> {
                let controller = platform.controller();
                // SAFETY: with_webview runs this callback on the live WebView2 UI thread.
                let core = unsafe { controller.CoreWebView2() }
                    .map_err(|e| format!("CoreWebView2: {e}"))?;
                let core: ICoreWebView2_2 = core.cast().map_err(|e| format!("cast: {e}"))?;
                // SAFETY: core is a live WebView2 object obtained on its UI thread.
                let manager = unsafe { core.CookieManager() }
                    .map_err(|e| format!("CookieManager: {e}"))?;

                let mut user_agent = String::new();
                // SAFETY: core is a live WebView2 object obtained on its UI thread.
                if let Ok(settings) = unsafe { core.Settings() } {
                    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings2;
                    if let Ok(settings2) = settings.cast::<ICoreWebView2Settings2>() {
                        let mut ua = windows_core::PWSTR::null();
                        // SAFETY: COM writes a settings-owned string into the local pointer.
                        unsafe {
                            let _ = settings2.UserAgent(&raw mut ua);
                        }
                        user_agent = pwstr_to_string(ua);
                    }
                }

                let mut receivers = Vec::new();
                for uri in uris {
                    let uri_wide: Vec<u16> =
                        uri.encode_utf16().chain(std::iter::once(0)).collect();
                    let (tx, rx) = tokio::sync::oneshot::channel::<HarvestResult>();
                    let handler = webview2_com::GetCookiesCompletedHandler::create(Box::new(
                        move |result, list| {
                            let mut pairs = Vec::new();
                            if let Err(e) = result {
                                let _ = tx.send(Err(format!("GetCookies error: {e}")));
                                return Err(e);
                            }
                            if let Some(list) = list {
                                let mut count: u32 = 0;
                                // SAFETY: list is the live cookie list supplied by GetCookies.
                                unsafe {
                                    let _ = list.Count(&raw mut count);
                                }
                                for i in 0..count {
                                    // SAFETY: i is bounded by the count read from the same list.
                                    if let Ok(cookie) = unsafe { list.GetValueAtIndex(i) } {
                                        let mut name = windows_core::PWSTR::null();
                                        let mut value = windows_core::PWSTR::null();
                                        let mut domain = windows_core::PWSTR::null();
                                        // SAFETY: cookie is live and the output strings stay allocated by it.
                                        unsafe {
                                            let _ = cookie.Name(&raw mut name);
                                            let _ = cookie.Value(&raw mut value);
                                            let _ = cookie.Domain(&raw mut domain);
                                        }
                                        let name = pwstr_to_string(name);
                                        let value = pwstr_to_string(value);
                                        let domain = pwstr_to_string(domain).to_lowercase();
                                        let name_lower = name.to_lowercase();
                                        let domain_matches =
                                            domain_markers.iter().any(|marker| domain.contains(marker));
                                        if !name.is_empty()
                                            && (domain_matches
                                                || name.starts_with("bb_")
                                                || name_lower.contains("ddos")
                                                || name_lower.contains("ddg")
                                                || name_lower.contains("cf_clearance")
                                                || name_lower.contains("guard"))
                                        {
                                            pairs.push((name, value));
                                        }
                                    }
                                }
                            }
                            let _ = tx.send(Ok(pairs));
                            Ok(())
                        },
                    ));
                    // SAFETY: manager and handler are live for the duration of the call.
                    unsafe {
                        manager.GetCookies(
                            windows_core::PCWSTR::from_raw(uri_wide.as_ptr()),
                            &handler,
                        )
                    }
                    .map_err(|e| format!("GetCookies call: {e}"))?;
                    receivers.push(rx);
                }
                Ok((user_agent, receivers))
            })();
            let _ = setup_tx.send(result);
        })
        .map_err(|e| format!("with_webview: {e}"))?;

    let (user_agent, receivers) = setup_rx.await.map_err(|e| format!("cookie setup: {e}"))??;
    let mut merged: Vec<(String, String)> = Vec::new();
    for rx in receivers {
        let pairs = rx.await.map_err(|e| format!("cookie handler: {e}"))??;
        for (name, value) in pairs {
            if !merged.iter().any(|(existing, _)| existing == &name) {
                merged.push((name, value));
            }
        }
    }
    let mut cookies = HashMap::new();
    for (name, value) in merged {
        cookies.insert(name, value);
    }
    Ok((cookies, user_agent))
}

#[cfg(target_os = "windows")]
fn pwstr_to_string(ptr: windows_core::PWSTR) -> String {
    if ptr.is_null() {
        return String::new();
    }
    // SAFETY: ptr is non-null and points to a null-terminated UTF-16 buffer.
    unsafe {
        let mut len = 0usize;
        while *ptr.0.add(len) != 0 {
            len += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(ptr.0, len))
    }
}

#[tauri::command]
pub async fn rutracker_logout(app_handle: tauri::AppHandle) -> Result<(), String> {
    delete_secret(RUTRACKER_CREDENTIAL);
    delete_secret(RUTRACKER_USER_AGENT);
    let path = rutracker_cookie_path(&app_handle);
    let _ = fs::remove_file(&path);
    #[cfg(target_os = "windows")]
    {
        use tauri::Manager;
        if let Some(window) = app_handle.get_webview_window(RUTRACKER_WEBVIEW_LABEL) {
            remove_webview_proxy_auth(&window).await;
            let _ = window.close();
        }
        if let Ok(mut stored) = RUTRACKER_WEBVIEW_PROXY.lock() {
            *stored = None;
        }
    }
    Ok(())
}

pub fn load_erai_cookies() -> HashMap<String, String> {
    load_secret(ERAI_CREDENTIAL)
        .ok()
        .and_then(|json| serde_json::from_str(&json).ok())
        .unwrap_or_default()
}

fn save_erai_cookies(cookies: &HashMap<String, String>) -> Result<(), String> {
    let json = serde_json::to_string(cookies).map_err(|error| error.to_string())?;
    save_secret(ERAI_CREDENTIAL, &json).map_err(|error| error.to_string())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn check_erai_session(
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<bool, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let cookies = load_erai_cookies();
    if cookies.is_empty() {
        return Ok(false);
    }
    let client = crate::scrapers::build_client(proxy.as_deref())?;
    let response = client
        .get("https://www.erai-raws.info/")
        .header("Cookie", cookies_to_header(&cookies))
        .send()
        .await
        .map_err(|error| format!("network: {error}"))?;
    if !response.status().is_success() {
        return Ok(false);
    }
    let body = read_body_limited(response).await?;
    let text = decode_page(&body).to_lowercase();
    Ok(!text.contains("log in to see the content") && !text.contains("wp-login.php"))
}

#[cfg(target_os = "windows")]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn erai_webview_login(
    app_handle: tauri::AppHandle,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;

    let webview_proxy = webview_proxy(resolve_proxy(proxy_url, proxyUrl), "erai-raws")?;
    let wanted = webview_proxy.as_ref().map(|proxy| proxy.marker.clone());

    if let Some(window) = app_handle.get_webview_window(ERAI_WEBVIEW_LABEL) {
        let current: Option<String> = ERAI_WEBVIEW_PROXY
            .lock()
            .ok()
            .and_then(|stored| stored.clone());
        if current == wanted {
            ensure_existing_webview_proxy_auth(&window, webview_proxy.as_ref()).await?;
            let _ = window.show();
            let _ = window.set_focus();
            return Ok("ok".to_string());
        }
        remove_webview_proxy_auth(&window).await;
        let _ = window.close();
    }
    let url: url::Url = "https://www.erai-raws.info/"
        .parse()
        .map_err(|error| format!("url: {error}"))?;
    let mut builder = tauri::WebviewWindowBuilder::new(
        &app_handle,
        ERAI_WEBVIEW_LABEL,
        tauri::WebviewUrl::External(url),
    )
    .title("Erai-Raws - sign in")
    .inner_size(480.0, 760.0)
    .min_inner_size(360.0, 560.0);
    if let Some(proxy) = webview_proxy.as_ref() {
        builder = builder.proxy_url(proxy.builder_url.clone());
    }
    let window = builder
        .data_directory(login_webview_data_dir(&app_handle, ERAI_WEBVIEW_LABEL)?)
        .build()
        .map_err(|error| format!("webview_open: {error}"))?;

    ensure_webview_proxy_auth(&window, webview_proxy.as_ref()).await?;
    if let Some(proxy) = webview_proxy {
        if let Ok(mut stored) = ERAI_WEBVIEW_PROXY.lock() {
            *stored = Some(proxy.marker);
        }
    } else if let Ok(mut stored) = ERAI_WEBVIEW_PROXY.lock() {
        *stored = None;
    }
    Ok("ok".to_string())
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn erai_webview_login(
    _app_handle: tauri::AppHandle,
    _proxy_url: Option<String>,
    _proxyUrl: Option<String>,
) -> Result<String, String> {
    Err("In-app browser login is only available on Windows".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub async fn erai_finish_webview_login(app_handle: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;

    let window = app_handle
        .get_webview_window(ERAI_WEBVIEW_LABEL)
        .ok_or_else(|| "webview_not_found".to_string())?;
    let (cookies, _) = harvest_webview_cookies(window.as_ref(), &["erai-raws"])
        .await
        .map_err(|error| format!("webview_save: {error}"))?;
    if !cookies.keys().any(|name| {
        let lower = name.to_lowercase();
        lower.starts_with("wordpress_logged_in_") || lower.starts_with("wordpress_sec_")
    }) {
        return Err("no_session".to_string());
    }
    save_erai_cookies(&cookies)?;
    // The hidden WebView stays alive for `erai_open_page`, so keep its owned
    // proxy-auth handler until logout, window destruction, or exit.
    let _ = window.hide();
    Ok("ok".to_string())
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub async fn erai_finish_webview_login(_app_handle: tauri::AppHandle) -> Result<String, String> {
    Err("In-app browser login is only available on Windows".to_string())
}

/// Reads the session the site writes after a successful login. Only the
/// animelib.org origin is inspected. The site persists its auth store as JSON,
/// sometimes nested or double encoded and under a field name that has changed
/// between builds, so every stored value is walked instead of one key. The
/// token travels from the page to Rust, never to the frontend.
#[cfg(target_os = "windows")]
const ANIMELIB_LOGIN_SCRIPT: &str = r#"(() => {
  const accessKeys = /^access[_-]?token$/i;
  const genericKeys = /^token$/i;
  const jwt = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
  const found = { access: [], token: [], jwt: [] };
  const collect = (value, depth) => {
    if (typeof value === "string") {
      if (value.length >= 20 && jwt.test(value)) found.jwt.push(value);
      else if (depth < 4 && value.length <= 200000) {
        const trimmed = value.trim();
        if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
          try { collect(JSON.parse(trimmed), depth + 1); } catch (error) {}
        }
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) collect(item, depth);
      return;
    }
    if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) {
        if (typeof item === "string" && item.length >= 20 && accessKeys.test(key)) {
          found.access.push(item);
        } else if (typeof item === "string" && item.length >= 20 && genericKeys.test(key)) {
          found.token.push(item);
        } else {
          collect(item, depth);
        }
      }
    }
  };
  try {
    if (!location.hostname.endsWith("animelib.org")) return { ready: false };
    for (const store of [localStorage, sessionStorage]) {
      if (!store) continue;
      for (let index = 0; index < store.length; index += 1) {
        const raw = store.getItem(store.key(index));
        if (!raw || raw.length > 200000) continue;
        let value = raw;
        try { value = JSON.parse(raw); } catch (error) {}
        collect(value, 0);
      }
    }
    const token = found.access[0] || found.token[0] || found.jwt[0];
    if (!token) return { ready: false };
    return { ready: true, token: token };
  } catch (error) {
    return { ready: false, error: String(error) };
  }
})()"#;

/// Open the site's own login page in a dedicated window. The proxy covers the
/// whole `WebView2` session, including the authorization hop and the redirect
/// back to animelib.org.
#[cfg(target_os = "windows")]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn animelib_webview_login(
    app_handle: tauri::AppHandle,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;

    let webview_proxy = webview_proxy(resolve_proxy(proxy_url, proxyUrl), "animelib")?;
    let wanted = webview_proxy.as_ref().map(|proxy| proxy.marker.clone());

    if let Some(window) = app_handle.get_webview_window(ANIMELIB_WEBVIEW_LABEL) {
        let current: Option<String> = ANIMELIB_WEBVIEW_PROXY
            .lock()
            .ok()
            .and_then(|stored| stored.clone());
        if current == wanted {
            ensure_existing_webview_proxy_auth(&window, webview_proxy.as_ref()).await?;
            let _ = window.show();
            let _ = window.set_focus();
            return Ok("ok".to_string());
        }
        remove_webview_proxy_auth(&window).await;
        let _ = window.close();
    }

    let url: url::Url = "https://animelib.org/"
        .parse()
        .map_err(|error| format!("url: {error}"))?;
    let mut builder = tauri::WebviewWindowBuilder::new(
        &app_handle,
        ANIMELIB_WEBVIEW_LABEL,
        tauri::WebviewUrl::External(url),
    )
    .title("AnimeLib - sign in")
    .inner_size(520.0, 800.0)
    .min_inner_size(380.0, 560.0);
    if let Some(proxy) = webview_proxy.as_ref() {
        builder = builder.proxy_url(proxy.builder_url.clone());
    }
    let window = builder
        .data_directory(login_webview_data_dir(&app_handle, ANIMELIB_WEBVIEW_LABEL)?)
        .build()
        .map_err(|error| format!("webview_open: {error}"))?;

    ensure_webview_proxy_auth(&window, webview_proxy.as_ref()).await?;
    if let Some(proxy) = webview_proxy {
        if let Ok(mut stored) = ANIMELIB_WEBVIEW_PROXY.lock() {
            *stored = Some(proxy.marker);
        }
    } else if let Ok(mut stored) = ANIMELIB_WEBVIEW_PROXY.lock() {
        *stored = None;
    }
    Ok("ok".to_string())
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn animelib_webview_login(
    _app_handle: tauri::AppHandle,
    _proxy_url: Option<String>,
    _proxyUrl: Option<String>,
) -> Result<String, String> {
    Err("In-app browser login is only available on Windows".to_string())
}

/// Wait for the site to store its session, validate it against `/auth/me` and
/// save it in the keyring. Polling stops when the window is closed, so cancel
/// is the window itself.
#[cfg(target_os = "windows")]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn animelib_finish_webview_login(
    app_handle: tauri::AppHandle,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;

    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(240);
    // The site can publish a stale token before its own refresh replaces it,
    // so a rejected token keeps the poll alive instead of ending the sign-in.
    let mut rejection: Option<String> = None;
    loop {
        if std::time::Instant::now() > deadline {
            return Err(rejection.unwrap_or_else(|| "login_timeout".to_string()));
        }
        let Some(window) = app_handle.get_webview_window(ANIMELIB_WEBVIEW_LABEL) else {
            return Err("webview_closed".to_string());
        };
        // A page that never runs the script (proxy prompt, navigation in
        // flight) must not hang the command; the loop retries until the
        // deadline instead.
        let script = tokio::time::timeout(
            std::time::Duration::from_secs(10),
            eval_webview_script(&window, ANIMELIB_LOGIN_SCRIPT.to_string()),
        )
        .await;
        let token = match script {
            Ok(Ok(Some(value))) => value
                .get("token")
                .and_then(serde_json::Value::as_str)
                .map(std::string::ToString::to_string),
            Ok(Ok(None) | Err(_)) | Err(_) => None,
        };
        if let Some(token) = token {
            let client = crate::stream::anime_lib_client::AnimeLibClient::with_token_and_proxy(
                token.clone(),
                proxy.clone(),
            )?;
            match client.auth_me().await {
                Ok(()) => {
                    save_secret(crate::stream::commands::ANIMELIB_TOKEN_ACCOUNT, &token)
                        .map_err(|error| error.to_string())?;
                    remove_webview_proxy_auth(&window).await;
                    let _ = window.hide();
                    let _ = window.close();
                    if let Ok(mut stored) = ANIMELIB_WEBVIEW_PROXY.lock() {
                        *stored = None;
                    }
                    return Ok("ok".to_string());
                }
                Err(error) => {
                    rejection = Some(format!("AnimeLib rejected the session: {error}"));
                }
            }
        }
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
    }
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn animelib_finish_webview_login(
    _app_handle: tauri::AppHandle,
    _proxy_url: Option<String>,
    _proxyUrl: Option<String>,
) -> Result<String, String> {
    Err("In-app browser login is only available on Windows".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub async fn erai_open_page(
    app_handle: tauri::AppHandle,
    page_url: String,
) -> Result<String, String> {
    use tauri::Manager;

    let parsed = url::Url::parse(&page_url).map_err(|error| format!("url: {error}"))?;
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    if parsed.scheme() != "https" || (host != "erai-raws.info" && host != "www.erai-raws.info") {
        return Err("The Erai-Raws URL is outside the allowed source".to_string());
    }
    let window = app_handle
        .get_webview_window(ERAI_WEBVIEW_LABEL)
        .ok_or_else(|| "webview_not_found".to_string())?;
    let escaped = serde_json::to_string(&page_url).map_err(|error| error.to_string())?;
    window
        .eval(format!("window.location.href = {escaped};"))
        .map_err(|error| format!("webview_open: {error}"))?;
    let _ = window.show();
    let _ = window.set_focus();
    Ok("ok".to_string())
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub async fn erai_open_page(
    _app_handle: tauri::AppHandle,
    _page_url: String,
) -> Result<String, String> {
    Err("In-app browser login is only available on Windows".to_string())
}

#[tauri::command]
pub async fn erai_logout(app_handle: tauri::AppHandle) -> Result<(), String> {
    delete_secret(ERAI_CREDENTIAL);
    #[cfg(target_os = "windows")]
    {
        use tauri::Manager;
        if let Some(window) = app_handle.get_webview_window(ERAI_WEBVIEW_LABEL) {
            remove_webview_proxy_auth(&window).await;
            let _ = window.close();
        }
        if let Ok(mut stored) = ERAI_WEBVIEW_PROXY.lock() {
            *stored = None;
        }
    }
    Ok(())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn rutracker_get_torrent_bytes(
    app_handle: tauri::AppHandle,
    topic_id: String,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<u8>, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let cookies = load_rutracker_cookies(&app_handle);
    if cookies.is_empty() {
        return Err("Not authenticated".to_string());
    }
    let download_url = format!("https://rutracker.org/forum/dl.php?t={topic_id}");
    let browser_response = if proxy.is_none() {
        rutracker_browser_fetch(&app_handle, &download_url).await?
    } else {
        None
    };
    let (status, bytes) = if let Some(response) = browser_response {
        (response.status, response.body)
    } else {
        let user_agent = load_rutracker_user_agent(&app_handle)
            .unwrap_or_else(|| crate::scrapers::RUTRACKER_DEFAULT_UA.to_string());
        let client = build_rutracker_client_with_ua(&user_agent, proxy.as_deref())?;
        let resp = client
            .get(&download_url)
            .header("Cookie", cookies_to_header(&cookies))
            .header("Referer", "https://rutracker.org/forum/viewtopic.php")
            .send()
            .await
            .map_err(|e| {
                tracing::warn!("rutracker torrent download failed: {e}");
                format!("Download failed: {e}")
            })?;
        let status = resp.status().as_u16();
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Read error: {e}"))?
            .to_vec();
        (status, bytes)
    };

    if !(200..300).contains(&status) {
        return Err(format!("Download returned HTTP {status}"));
    }

    let text = decode_page(&bytes);
    if let Some(label) = detect_challenge(&text) {
        return Err(format!("blocked: {label}"));
    }

    if extract_info_hash(&bytes).is_err() {
        return Err("Downloaded content is not a valid .torrent file".to_string());
    }

    Ok(bytes)
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn rutracker_get_magnet(
    app_handle: tauri::AppHandle,
    topic_id: String,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    let bytes = rutracker_get_torrent_bytes(app_handle, topic_id, proxy_url, proxyUrl).await?;
    let info_hash = extract_info_hash(&bytes)?;
    let name = extract_torrent_name(&bytes).unwrap_or_default();

    let mut magnet = format!("magnet:?xt=urn:btih:{info_hash}");
    if !name.is_empty() {
        magnet.push_str("&dn=");
        magnet.push_str(&url_encode(&name));
    }

    if let Ok(announce) = extract_announce_url(&bytes) {
        if !announce.is_empty() {
            magnet.push_str("&tr=");
            magnet.push_str(&url_encode(&announce));
        }
    }

    Ok(magnet)
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn nekobt_set_api_key(
    app_handle: tauri::AppHandle,
    api_key: String,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    let key = api_key.trim().to_string();
    if key.is_empty() {
        return Err("API key cannot be empty".to_string());
    }
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let client = build_nekobt_client(proxy.as_deref())?;
    let resp = client
        .get("https://nekobt.to/api/v1/announcements")
        .header("Cookie", format!("ssid={key}"))
        .send()
        .await
        .map_err(|e| format!("Connection failed: {e}"))?;

    if !resp.status().is_success() {
        return Err("Invalid API key or connection error".to_string());
    }

    let body: serde_json::Value = resp
        .bytes()
        .await
        .map_err(|e| format!("Read error: {e}"))
        .and_then(|b| serde_json::from_slice(&b).map_err(|e| format!("Parse error: {e}")))?;

    if body
        .get("error")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(true)
    {
        let msg = body
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Invalid API key");
        return Err(msg.to_string());
    }

    save_nekobt_api_key(&app_handle, &key)?;
    Ok("ok".to_string())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn check_nekobt_session(
    app_handle: tauri::AppHandle,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<bool, String> {
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let key = load_nekobt_api_key(&app_handle);
    if key.is_empty() {
        return Ok(false);
    }
    let client = build_nekobt_client(proxy.as_deref())?;
    let resp = client
        .get("https://nekobt.to/api/v1/announcements")
        .header("Cookie", format!("ssid={key}"))
        .send()
        .await;

    resp.map_or(Ok(false), |r| Ok(r.status().is_success()))
}

#[tauri::command]
pub async fn nekobt_logout(app_handle: tauri::AppHandle) -> Result<(), String> {
    delete_secret(NEKOBT_CREDENTIAL);
    let path = nekobt_api_key_path(&app_handle);
    let _ = fs::remove_file(&path);
    Ok(())
}

/// Reads the session the site serializes into its Astro devalue state. The
/// access token travels from the page to Rust and never reaches the frontend.
#[cfg(target_os = "windows")]
const ASURASCANS_MY_LOGIN_SCRIPT: &str = r#"(() => {
  const tokenKeys = ["accessToken", "access_token"];
  const find = (value, depth) => {
    if (!value || typeof value !== "object" || depth > 16) return null;
    if (Array.isArray(value)) {
      for (const item of value) {
        const nested = find(item, depth + 1);
        if (nested) return nested;
      }
      return null;
    }
    for (const [key, item] of Object.entries(value)) {
      if (tokenKeys.includes(key) && typeof item === "string" && item.length >= 16) return item;
      const nested = find(item, depth + 1);
      if (nested) return nested;
    }
    return null;
  };
  const readState = () => {
    try {
      if (!location.hostname.endsWith("asurascans.my")) return null;
      const raw = document.getElementById("it-astro-state")?.textContent || "";
      if (!raw || !raw.includes("accessToken")) return null;
      const data = JSON.parse(raw);
      if (!Array.isArray(data)) return null;
      const decode = (index, depth) => {
        if (depth > 64) return undefined;
        if (typeof index === "number" && index < 0) return undefined;
        const value = data[index];
        if (value === null || typeof value !== "object") return value;
        if (Array.isArray(value)) {
          if (value[0] === "Map") {
            const out = {};
            for (let i = 1; i + 1 < value.length; i += 2) {
              out[String(decode(value[i], depth + 1))] = decode(value[i + 1], depth + 1);
            }
            return out;
          }
          if (["URL", "Date", "BigInt", "RegExp"].includes(value[0])) {
            return decode(value[1], depth + 1);
          }
          if (value[0] === "Set") return value.slice(1).map((item) => decode(item, depth + 1));
          return value.map((item) => decode(item, depth + 1));
        }
        const out = {};
        for (const [key, item] of Object.entries(value)) out[key] = decode(item, depth + 1);
        return out;
      };
      return find(decode(0, 0), 0);
    } catch (error) {
      return null;
    }
  };
  const token = readState();
  if (token) return { ready: true, token: token };
  try {
    for (const store of [localStorage, sessionStorage]) {
      if (!store) continue;
      for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index);
        const raw = key ? store.getItem(key) : null;
        if (!raw || raw.length > 200000) continue;
        let parsed = raw;
        try { parsed = JSON.parse(raw); } catch (error) {}
        const found = find(parsed, 0);
        if (found) return { ready: true, token: found };
      }
    }
  } catch (error) {}
  return { ready: false };
})()"#;

#[cfg(target_os = "windows")]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn asurascansmy_webview_login(
    app_handle: tauri::AppHandle,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;

    let webview_proxy = webview_proxy(resolve_proxy(proxy_url, proxyUrl), "asurascansmy")?;
    let wanted = webview_proxy.as_ref().map(|proxy| proxy.marker.clone());

    if let Some(window) = app_handle.get_webview_window(ASURASCANSMY_WEBVIEW_LABEL) {
        let current: Option<String> = ASURASCANS_MY_WEBVIEW_PROXY
            .lock()
            .ok()
            .and_then(|stored| stored.clone());
        if current == wanted {
            ensure_existing_webview_proxy_auth(&window, webview_proxy.as_ref()).await?;
            let _ = window.show();
            let _ = window.set_focus();
            return Ok("ok".to_string());
        }
        remove_webview_proxy_auth(&window).await;
        let _ = window.close();
    }

    let url: url::Url = "https://asurascans.my/account/sign-in"
        .parse()
        .map_err(|error| format!("url: {error}"))?;
    let mut builder = tauri::WebviewWindowBuilder::new(
        &app_handle,
        ASURASCANSMY_WEBVIEW_LABEL,
        tauri::WebviewUrl::External(url),
    )
    .title("AsuraScans (my) - sign in")
    .inner_size(520.0, 800.0)
    .min_inner_size(380.0, 560.0);
    if let Some(proxy) = webview_proxy.as_ref() {
        builder = builder.proxy_url(proxy.builder_url.clone());
    }
    let window = builder
        .data_directory(login_webview_data_dir(
            &app_handle,
            ASURASCANSMY_WEBVIEW_LABEL,
        )?)
        .build()
        .map_err(|error| format!("webview_open: {error}"))?;

    ensure_webview_proxy_auth(&window, webview_proxy.as_ref()).await?;
    if let Some(proxy) = webview_proxy {
        if let Ok(mut stored) = ASURASCANS_MY_WEBVIEW_PROXY.lock() {
            *stored = Some(proxy.marker);
        }
    } else if let Ok(mut stored) = ASURASCANS_MY_WEBVIEW_PROXY.lock() {
        *stored = None;
    }
    Ok("ok".to_string())
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn asurascansmy_webview_login(
    _app_handle: tauri::AppHandle,
    _proxy_url: Option<String>,
    _proxyUrl: Option<String>,
) -> Result<String, String> {
    Err("In-app browser login is only available on Windows".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn asurascansmy_finish_webview_login(
    app_handle: tauri::AppHandle,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    use tauri::Manager;

    let proxy = resolve_proxy(proxy_url, proxyUrl);
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(240);
    let mut rejection: Option<String> = None;
    loop {
        if std::time::Instant::now() > deadline {
            return Err(rejection.unwrap_or_else(|| "login_timeout".to_string()));
        }
        let Some(window) = app_handle.get_webview_window(ASURASCANSMY_WEBVIEW_LABEL) else {
            return Err("webview_closed".to_string());
        };
        let script = tokio::time::timeout(
            std::time::Duration::from_secs(10),
            eval_webview_script(&window, ASURASCANS_MY_LOGIN_SCRIPT.to_string()),
        )
        .await;
        let token = match script {
            Ok(Ok(Some(value))) => value
                .get("token")
                .and_then(serde_json::Value::as_str)
                .map(std::string::ToString::to_string),
            Ok(Ok(None) | Err(_)) | Err(_) => None,
        };
        if let Some(token) = token {
            match validate_asurascansmy_token(&token, proxy.as_deref()).await {
                Ok(true) => {
                    let (cookies, user_agent) = harvest_webview_cookies_for(
                        window.as_ref(),
                        &["", "https://asurascans.my/", "https://api.asurascans.my/"],
                        &["asurascans"],
                    )
                    .await
                    .map_err(|error| format!("webview_save: {error}"))?;
                    let session = AsurascansmySession {
                        token,
                        cookies,
                        user_agent,
                    };
                    save_asurascansmy_session(&session)?;
                    remove_webview_proxy_auth(&window).await;
                    let _ = window.hide();
                    let _ = window.close();
                    if let Ok(mut stored) = ASURASCANS_MY_WEBVIEW_PROXY.lock() {
                        *stored = None;
                    }
                    return Ok("ok".to_string());
                }
                Ok(false) => {
                    rejection = Some("AsuraScans (my) rejected the session".to_string());
                }
                Err(error) => {
                    rejection = Some(format!("AsuraScans (my) session check failed: {error}"));
                }
            }
        }
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
    }
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
#[allow(non_snake_case)]
pub async fn asurascansmy_finish_webview_login(
    _app_handle: tauri::AppHandle,
    _proxy_url: Option<String>,
    _proxyUrl: Option<String>,
) -> Result<String, String> {
    Err("In-app browser login is only available on Windows".to_string())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn asurascansmy_check_session(
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<bool, String> {
    let Some(session) = load_asurascansmy_session() else {
        return Ok(false);
    };
    if session.token.trim().is_empty() {
        return Ok(false);
    }
    let proxy = resolve_proxy(proxy_url, proxyUrl);
    validate_asurascansmy_token(&session.token, proxy.as_deref()).await
}

#[tauri::command]
pub async fn asurascansmy_logout(app_handle: tauri::AppHandle) -> Result<(), String> {
    delete_secret(ASURASCANSMY_CREDENTIAL);
    #[cfg(target_os = "windows")]
    {
        use tauri::Manager;
        if let Some(window) = app_handle.get_webview_window(ASURASCANSMY_WEBVIEW_LABEL) {
            remove_webview_proxy_auth(&window).await;
            let _ = window.close();
        }
        if let Ok(mut stored) = ASURASCANS_MY_WEBVIEW_PROXY.lock() {
            *stored = None;
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = app_handle;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "windows")]
    struct DropFlag(std::sync::Arc<std::sync::atomic::AtomicBool>);

    #[cfg(target_os = "windows")]
    impl Drop for DropFlag {
        fn drop(&mut self) {
            self.0.store(true, Ordering::SeqCst);
        }
    }

    #[cfg(target_os = "windows")]
    fn dummy_secrets() -> ProxyAuthSecrets {
        std::sync::Arc::new(Mutex::new(Some(ProxyAuthCredentials {
            username: String::from("dummy-user"),
            password: String::from("dummy-pass"),
        })))
    }

    #[cfg(target_os = "windows")]
    fn dummy_auth_handler(
        dropped: std::sync::Arc<std::sync::atomic::AtomicBool>,
        secrets: &ProxyAuthSecrets,
    ) -> BasicAuthHandler {
        let guard = DropFlag(dropped);
        let secrets = std::sync::Arc::clone(secrets);
        webview2_com::BasicAuthenticationRequestedEventHandler::create(Box::new(
            move |_sender, _args| {
                // The real handler keeps the shared credentials slot in its
                // closure; tests only check the capture lifetime.
                let _keep = (&guard, &secrets);
                Ok(())
            },
        ))
    }

    #[cfg(target_os = "windows")]
    fn test_proxy_registration(
        label: &str,
        token: i64,
        handler: BasicAuthHandler,
        secrets: ProxyAuthSecrets,
    ) -> WebviewProxyAuthRegistration {
        WebviewProxyAuthRegistration {
            generation: next_proxy_auth_generation(),
            label: label.to_string(),
            token,
            handler,
            secrets,
            source: None,
        }
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn com_proxy_auth_handler_releases_closure_when_last_reference_drops() {
        let dropped = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let secrets = dummy_secrets();
        let handler = dummy_auth_handler(dropped.clone(), &secrets);
        assert!(!dropped.load(Ordering::SeqCst));
        let clone = handler.clone();
        drop(handler);
        assert!(
            !dropped.load(Ordering::SeqCst),
            "a cloned COM reference must keep the handler alive"
        );
        drop(clone);
        assert!(
            dropped.load(Ordering::SeqCst),
            "the last COM release must drop the captured closure"
        );
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn com_proxy_auth_replacement_releases_previous_handler() {
        let label = format!("test-proxy-replace-{}", std::process::id());
        let first_dropped = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let first_secrets = dummy_secrets();
        let first = test_proxy_registration(
            &label,
            11,
            dummy_auth_handler(first_dropped.clone(), &first_secrets),
            std::sync::Arc::clone(&first_secrets),
        );
        let first_generation = first.generation;
        store_proxy_auth_registration(first);
        crate::sync_utils::lock_or_recover(&WEBVIEW_PROXY_AUTH_GENERATIONS, "proxy auth test")
            .insert(label.clone(), first_generation);

        let previous = take_proxy_auth_generation(&label).expect("previous generation");
        assert_eq!(previous, first_generation);
        cleanup_proxy_auth_generation(&label, previous, |_token| {
            Err::<(), &'static str>("stale controller")
        });
        assert!(first_dropped.load(Ordering::SeqCst));
        assert!(first_secrets.lock().expect("secrets lock").is_none());

        let second_dropped = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let second_secrets = dummy_secrets();
        let second = test_proxy_registration(
            &label,
            22,
            dummy_auth_handler(second_dropped.clone(), &second_secrets),
            std::sync::Arc::clone(&second_secrets),
        );
        let second_generation = second.generation;
        store_proxy_auth_registration(second);
        crate::sync_utils::lock_or_recover(&WEBVIEW_PROXY_AUTH_GENERATIONS, "proxy auth test")
            .insert(label.clone(), second_generation);
        assert!(!second_dropped.load(Ordering::SeqCst));
        assert!(second_secrets.lock().expect("secrets lock").is_some());

        cleanup_proxy_auth_generation(&label, second_generation, |_| Ok::<(), &'static str>(()));
        assert!(second_dropped.load(Ordering::SeqCst));
        assert!(second_secrets.lock().expect("secrets lock").is_none());
        assert!(take_proxy_auth_generation(&label).is_none());
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn com_proxy_auth_failed_unregister_still_releases_owned_handler() {
        let label = format!("test-proxy-error-{}", std::process::id());
        let dropped = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let secrets = dummy_secrets();
        let registration = test_proxy_registration(
            &label,
            33,
            dummy_auth_handler(dropped.clone(), &secrets),
            std::sync::Arc::clone(&secrets),
        );
        let generation = registration.generation;
        store_proxy_auth_registration(registration);
        crate::sync_utils::lock_or_recover(&WEBVIEW_PROXY_AUTH_GENERATIONS, "proxy auth test")
            .insert(label.clone(), generation);

        let mut unregister_called = false;
        cleanup_proxy_auth_generation(&label, generation, |token| {
            assert_eq!(token, 33);
            unregister_called = true;
            Err::<(), &'static str>("remove failed")
        });
        assert!(unregister_called);
        assert!(dropped.load(Ordering::SeqCst));
        assert!(
            secrets.lock().expect("secrets lock").is_none(),
            "credentials must be cleared even when unregister fails"
        );
        assert!(take_proxy_auth_generation(&label).is_none());
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn com_proxy_auth_window_destroy_releases_registration_without_controller() {
        let label = format!("test-proxy-destroy-{}", std::process::id());
        let dropped = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let secrets = dummy_secrets();
        let registration = test_proxy_registration(
            &label,
            44,
            dummy_auth_handler(dropped.clone(), &secrets),
            std::sync::Arc::clone(&secrets),
        );
        let generation = registration.generation;
        store_proxy_auth_registration(registration);
        crate::sync_utils::lock_or_recover(&WEBVIEW_PROXY_AUTH_GENERATIONS, "proxy auth test")
            .insert(label.clone(), generation);

        cleanup_proxy_auth_generation(&label, generation, |_| ());
        assert!(dropped.load(Ordering::SeqCst));
        assert!(secrets.lock().expect("secrets lock").is_none());
        assert!(take_proxy_auth_generation(&label).is_none());
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn rutracker_credential_reads_legacy_and_stores_larger_sessions() {
        let service = format!("iluhaAnime.test.{}", std::process::id());
        let entry = keyring::Entry::new(&service, RUTRACKER_CREDENTIAL).unwrap();
        let legacy = HashMap::from([("bb_session".to_string(), "legacy".to_string())]);
        let large = HashMap::from([("bb_session".to_string(), "x".repeat(1600))]);
        let large_json = serde_json::to_string(&large).unwrap();

        let legacy_write = entry.set_password(&serde_json::to_string(&legacy).unwrap());
        let legacy_read = read_rutracker_cookie_credential(&entry);
        let oversized_password = entry.set_password(&large_json);
        let large_write = write_rutracker_cookie_credential(&entry, &large);
        let large_read = read_rutracker_cookie_credential(&entry);
        entry.delete_credential().unwrap();

        assert!(legacy_write.is_ok());
        assert_eq!(legacy_read, Some(legacy));
        assert!(matches!(
            oversized_password,
            Err(keyring::Error::TooLong(..))
        ));
        assert!(large_write.is_ok());
        assert_eq!(large_read, Some(large));
    }

    #[test]
    fn optimized_e2e_credentials_never_use_the_production_service() {
        assert_eq!(
            keyring_service_for("iluhaAnime.e2e", false),
            "iluhaAnime.iluhaAnime.e2e"
        );
        assert_eq!(
            keyring_service_for("iluhaAnime.e2e", true),
            "iluhaAnime.iluhaAnime.e2e"
        );
        assert_eq!(keyring_service_for("iluhaAnime", false), "iluhaAnime");
        assert_eq!(
            keyring_service_for("iluhaAnime", true),
            "iluhaAnime.iluhaAnime"
        );
    }

    #[test]
    fn parses_cookie_header_format() {
        let parsed = parse_cookie_input("bb_session=abc; uid=123; bb_data=xyz").unwrap();
        assert_eq!(parsed.get("bb_session").map(String::as_str), Some("abc"));
        assert_eq!(parsed.get("uid").map(String::as_str), Some("123"));
        assert_eq!(parsed.get("bb_data").map(String::as_str), Some("xyz"));
    }

    #[test]
    fn parses_cookie_header_with_equals_in_value() {
        let parsed = parse_cookie_input("a=1=2; b=3").unwrap();
        assert_eq!(parsed.get("a").map(String::as_str), Some("1=2"));
        assert_eq!(parsed.get("b").map(String::as_str), Some("3"));
    }

    #[test]
    fn parses_cookie_json_object() {
        let parsed = parse_cookie_input(r#"{"bb_session":"abc","uid":"42"}"#).unwrap();
        assert_eq!(parsed.get("bb_session").map(String::as_str), Some("abc"));
        assert_eq!(parsed.get("uid").map(String::as_str), Some("42"));
    }

    #[test]
    fn rejects_empty_or_garbage_cookies() {
        assert!(parse_cookie_input("").is_err());
        assert!(parse_cookie_input("   ").is_err());
        assert!(parse_cookie_input("no-equals-here").unwrap().is_empty());
        assert!(parse_cookie_input("{not json").is_err());
    }

    #[test]
    fn parses_netscape_cookie_file_export() {
        let input = r"# Netscape HTTP Cookie File
# http://curl.haxx.se/rfc/cookie_spec.html

.rutracker.org	TRUE	/forum/	FALSE	1815770953	bb_guid	sRfbwEdiN0sG
.rutracker.org	TRUE	/forum/	TRUE	1821182794	bb_session	0-42176024-xRj24mi9mIQoRzt95v2N
";
        let parsed = parse_cookie_input(input).unwrap();
        assert_eq!(
            parsed.get("bb_session").map(String::as_str),
            Some("0-42176024-xRj24mi9mIQoRzt95v2N")
        );
        assert_eq!(
            parsed.get("bb_guid").map(String::as_str),
            Some("sRfbwEdiN0sG")
        );
    }

    #[test]
    fn parses_netscape_file_with_httponly_prefix_and_mixed_formats() {
        let input = "#HttpOnly_.rutracker.org\tTRUE\t/\tTRUE\t0\tbb_session\tabc=def\nbb_guid=xyz";
        let parsed = parse_cookie_input(input).unwrap();
        assert_eq!(
            parsed.get("bb_session").map(String::as_str),
            Some("abc=def")
        );
        assert_eq!(parsed.get("bb_guid").map(String::as_str), Some("xyz"));
    }

    #[test]
    fn detects_anti_bot_challenge_markers() {
        assert_eq!(
            detect_challenge("cf-chl-platform"),
            Some("anti-bot challenge (Cloudflare)")
        );
        assert_eq!(
            detect_challenge("Just a moment..."),
            Some("anti-bot challenge")
        );
        assert_eq!(
            detect_challenge("DDoS-Guard protection"),
            Some("anti-bot challenge (DDoS-Guard)")
        );
        assert_eq!(detect_challenge("Обычная страница форума"), None);
    }

    #[test]
    fn session_detection_requires_authenticated_markers_and_rejects_challenges() {
        assert!(session_is_logged_in("profile.php?mode=viewprofile"));
        assert!(session_is_logged_in("Добро пожаловать на форум - Выход"));
        assert!(!session_is_logged_in("login-form-full"));
        assert!(!session_is_logged_in("Just a moment... DDoS-Guard"));
    }
    #[test]
    fn captcha_word_alone_is_treated_as_block() {
        assert_eq!(
            detect_challenge("please solve the captcha"),
            Some("captcha")
        );
    }

    #[test]
    fn decode_page_prefers_utf8_over_windows1251() {
        let utf8 = "Привет".as_bytes();
        assert_eq!(decode_page(utf8), "Привет");
        let cp1251 = [0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2];
        assert_eq!(decode_page(&cp1251), "Привет");
    }

    #[tokio::test]
    #[ignore = "live Rutracker network check"]
    async fn rutracker_client_can_reach_forum() {
        let client = build_rutracker_client(None).expect("rutracker test client must build");
        let resp = client
            .get("https://rutracker.org/forum/index.php")
            .send()
            .await
            .expect("network request should not fail");
        assert!(
            resp.status().is_success(),
            "expected a successful status, got {}",
            resp.status()
        );
        let bytes = read_body_limited(resp)
            .await
            .expect("bounded rutracker body must read");
        let text = decode_page(&bytes);
        println!(
            "rutracker responded with {} bytes; challenge: {:?}",
            bytes.len(),
            detect_challenge(&text)
        );
    }
}
