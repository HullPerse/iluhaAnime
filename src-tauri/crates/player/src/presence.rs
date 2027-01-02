//! Toolkit-independent Discord Rich Presence for the native player.
//!
//! Builds the Watching card with the shared media parser, preserves the legacy
//! privacy/opt-out settings, suppresses duplicate or jittered updates, and
//! forwards meaningful changes to a [`PresenceTransport`]. The application's
//! Discord service implements the transport; tests use a mock transport.

use crate::state::{PlaybackPhase, PlaybackState};
use media_parser::{MediaFileParse, MediaParser};
use serde::{Deserialize, Serialize};
use std::fmt::Write as _;
use std::time::{SystemTime, UNIX_EPOCH};

const ANILIST_ORIGIN: &str = "https://anilist.co";
const MAX_TEXT_CHARS: usize = 128;
const MAX_BUTTON_LABEL_CHARS: usize = 32;
const MAX_URL_CHARS: usize = 512;
const WATCHING_TYPE: u8 = 3;

/// A timestamp anchor that moves further than this is a seek, not jitter.
pub const PRESENCE_TOL_MS: u64 = 1_500;

const BUTTON_ANILIST: &str = "Открыть на AniList";
const BUTTON_SEARCH: &str = "Найти на AniList";
const PAUSED_LABEL: &str = "Пауза";

/// A presence card ready for Discord or an intermediate transport.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceActivity {
    pub details: Option<String>,
    pub state: Option<String>,
    /// Unix time in milliseconds.
    pub start_timestamp: Option<i64>,
    /// Unix time in milliseconds.
    pub end_timestamp: Option<i64>,
    pub activity_type: Option<u8>,
    pub buttons: Vec<PresenceButton>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceButton {
    pub label: String,
    pub url: String,
}

/// User settings that control the card.
///
/// `enabled` is the global Discord Rich Presence opt-out
/// (`discordRpcEnabled`). `parse_titles` mirrors `parseTitlesPlayer`: when it
/// is off, only the file name is shown and searched.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct PresenceSettings {
    pub enabled: bool,
    pub parse_titles: bool,
}

/// The media currently loaded in the player.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PresenceMedia {
    /// Local file path, parsed with the shared media parser.
    Local(String),
    /// Catalog/HLS stream metadata. `episode_number` is optional for direct
    /// HTTP/ICY previews that do not carry an episode.
    Stream {
        title: String,
        episode_number: Option<i32>,
        episode_title: String,
        anilist_id: Option<i64>,
    },
}

/// Playback values relevant to Rich Presence.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct PresencePlayback {
    pub paused: bool,
    pub eof: bool,
    pub position_seconds: f64,
    pub duration_seconds: f64,
}

impl PresencePlayback {
    /// Maps a ready native-player snapshot. Opening, recovery and failure
    /// phases return `None` so they do not publish a stale or empty card.
    pub fn from_state(state: &PlaybackState) -> Option<Self> {
        (state.phase == PlaybackPhase::Ready).then(|| Self {
            paused: state.paused == Some(true),
            eof: state.eof,
            position_seconds: state.position.map_or(0.0, |sample| sample.seconds),
            duration_seconds: state.duration_seconds.unwrap_or(0.0),
        })
    }

    fn timestamps(self, now_ms: i64) -> Option<(i64, i64)> {
        if self.paused || self.eof {
            return None;
        }
        if !self.duration_seconds.is_finite() || self.duration_seconds <= 0.0 {
            return None;
        }
        if !self.position_seconds.is_finite() {
            return None;
        }
        let duration_ms = (self.duration_seconds * 1000.0).round();
        if !duration_ms.is_finite() || duration_ms <= 0.0 {
            return None;
        }
        let position = self.position_seconds.clamp(0.0, self.duration_seconds);
        let position_ms = (position * 1000.0).round();
        let start = now_ms.saturating_sub(position_ms as i64);
        let end = start.saturating_add(duration_ms as i64);
        (end > start).then_some((start, end))
    }
}

/// Destination for presence changes. The app-side Discord service implements
/// this directly; unit tests use a mock.
pub trait PresenceTransport {
    fn set(&self, activity: PresenceActivity);
    fn clear(&self);
}

/// Current Unix time in milliseconds for card anchors.
pub fn now_unix_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| {
            i64::try_from(elapsed.as_millis()).unwrap_or(i64::MAX)
        })
}

struct PresenceCard {
    details: Option<String>,
    state: Option<String>,
    button: Option<PresenceButton>,
}

impl PresenceCard {
    fn build(parser: &mut MediaParser, media: &PresenceMedia, parse_titles: bool) -> Option<Self> {
        match media {
            PresenceMedia::Local(path) => local_card(parser, path, parse_titles),
            PresenceMedia::Stream {
                title,
                episode_number,
                episode_title,
                anilist_id,
            } => Some(stream_card(
                title,
                *episode_number,
                episode_title,
                *anilist_id,
            )),
        }
    }

    fn activity(&self, playback: PresencePlayback, now_ms: i64) -> PresenceActivity {
        let state = if playback.paused {
            Some(
                match self.state.as_deref().filter(|state| !state.is_empty()) {
                    Some(state) => format!("{state} - {PAUSED_LABEL}"),
                    None => PAUSED_LABEL.to_string(),
                },
            )
        } else {
            self.state.clone()
        };
        let timestamps = playback.timestamps(now_ms);
        PresenceActivity {
            details: self.details.clone(),
            state: state.filter(|state| !state.is_empty()),
            start_timestamp: timestamps.map(|(start, _)| start),
            end_timestamp: timestamps.map(|(_, end)| end),
            activity_type: Some(WATCHING_TYPE),
            buttons: self.button.clone().into_iter().collect(),
        }
    }
}

/// Stateful presence controller. Media parsing and card construction happen
/// only when the media or privacy setting changes; ordinary playback ticks only
/// update timestamps and never cross Tauri IPC.
pub struct PlayerPresence<T: PresenceTransport> {
    transport: T,
    parser: MediaParser,
    settings: PresenceSettings,
    media: Option<PresenceMedia>,
    card: Option<PresenceCard>,
    playback: Option<PresencePlayback>,
    last_sent: Option<PresenceActivity>,
}

impl<T: PresenceTransport> PlayerPresence<T> {
    pub fn new(settings: PresenceSettings, transport: T) -> Self {
        Self {
            transport,
            parser: MediaParser::with_capacities(8, 8, 8, 8),
            settings,
            media: None,
            card: None,
            playback: None,
            last_sent: None,
        }
    }

    /// Replaces the active media. For a new episode this keeps the previous
    /// card until the next ready snapshot updates it, avoiding a clear/set
    /// flicker. Passing `None` clears the player card.
    pub fn set_media(&mut self, media: Option<&PresenceMedia>, now_ms: i64) {
        if self.media.as_ref() == media {
            return;
        }
        self.media = media.cloned();
        self.playback = None;
        self.card = self
            .media
            .as_ref()
            .filter(|_| self.settings.enabled)
            .and_then(|media| {
                PresenceCard::build(&mut self.parser, media, self.settings.parse_titles)
            });
        if self.media.is_none() {
            self.clear_transport();
        } else if self.settings.enabled {
            self.publish(now_ms);
        }
    }

    /// Updates privacy/opt-out settings at runtime. Disabling clears an active
    /// card once; enabling publishes the current card when media is loaded.
    pub fn set_settings(&mut self, settings: PresenceSettings, now_ms: i64) {
        if self.settings == settings {
            return;
        }
        let card_changed =
            !self.settings.enabled || self.settings.parse_titles != settings.parse_titles;
        self.settings = settings;
        if card_changed && settings.enabled {
            self.card = self.media.as_ref().and_then(|media| {
                PresenceCard::build(&mut self.parser, media, self.settings.parse_titles)
            });
        }
        if !settings.enabled {
            self.clear_transport();
            return;
        }
        self.publish(now_ms);
    }

    /// Feeds a ready playback snapshot. While opted out the snapshot is kept
    /// only so enabling presence can publish the current state immediately.
    pub fn observe(&mut self, playback: PresencePlayback, now_ms: i64) {
        self.playback = Some(playback);
        self.publish(now_ms);
    }

    /// Clears the player card and resets the controller. Safe to call on
    /// window close, final queue finish, and drop.
    pub fn close(&mut self) {
        self.clear_transport();
        self.media = None;
        self.card = None;
        self.playback = None;
    }

    fn publish(&mut self, now_ms: i64) {
        if !self.settings.enabled {
            return;
        }
        let Some(card) = self.card.as_ref() else {
            self.clear_transport();
            return;
        };
        let Some(playback) = self.playback else {
            return;
        };
        let activity = card.activity(playback, now_ms);
        let due = self
            .last_sent
            .as_ref()
            .is_none_or(|previous| should_publish(previous, &activity));
        if due {
            self.transport.set(activity.clone());
            self.last_sent = Some(activity);
        }
    }

    fn clear_transport(&mut self) {
        if self.last_sent.take().is_some() {
            self.transport.clear();
        }
    }
}

impl<T: PresenceTransport> Drop for PlayerPresence<T> {
    fn drop(&mut self) {
        self.close();
    }
}

/// Everything the card shows except the running clock.
pub fn same_card(left: &PresenceActivity, right: &PresenceActivity) -> bool {
    left.details == right.details
        && left.state == right.state
        && left.activity_type == right.activity_type
        && left.buttons == right.buttons
}

/// True when the Discord clock has to be re-anchored: pause/resume, timeline
/// jump, or a clock appearing/disappearing. Small snapshot jitter is ignored.
pub fn presence_drifted(left: &PresenceActivity, right: &PresenceActivity) -> bool {
    if left.start_timestamp.is_some() != right.start_timestamp.is_some() {
        return true;
    }
    if left.end_timestamp.is_some() != right.end_timestamp.is_some() {
        return true;
    }
    let (Some(left_start), Some(right_start)) = (left.start_timestamp, right.start_timestamp)
    else {
        return false;
    };
    if left_start.abs_diff(right_start) >= PRESENCE_TOL_MS {
        return true;
    }
    match (left.end_timestamp, right.end_timestamp) {
        (Some(left_end), Some(right_end)) => left_end.abs_diff(right_end) >= PRESENCE_TOL_MS,
        _ => false,
    }
}

fn should_publish(previous: &PresenceActivity, next: &PresenceActivity) -> bool {
    !same_card(previous, next) || presence_drifted(previous, next)
}

fn local_card(parser: &mut MediaParser, path: &str, parse_titles: bool) -> Option<PresenceCard> {
    if path.is_empty() {
        return None;
    }
    if !parse_titles {
        return filename_card(path);
    }
    let parsed = parser.parse_path_shared(path);
    let title = parsed.title.trim();
    if title.is_empty() {
        return filename_card(path);
    }
    let season = parsed
        .season
        .or_else(|| {
            let (dir, _) = split_path(path);
            dir.and_then(|dir| parser.directory_season(dir))
        })
        .filter(|season| *season != u32::MAX && *season != 0);
    let details = match parsed.arc.as_deref().filter(|arc| !arc.is_empty()) {
        Some(arc) => format!("{title}: {arc}"),
        None => title.to_string(),
    };
    let episode_number = parsed
        .episode
        .number
        .or(parsed.episode.number_alt)
        .filter(|number| *number != u32::MAX);
    let episode_title = parsed
        .episode
        .title
        .as_deref()
        .filter(|title| !title.is_empty());
    let mut parts = Vec::new();
    if let Some(season) = season {
        parts.push(format!("Сезон {season}"));
    }
    match (episode_number, episode_title) {
        (_, Some(title)) => parts.push(format!("Серия: {title}")),
        (Some(number), None) => parts.push(format!("Серия {number}")),
        (None, None) => {}
    }
    let state = (!parts.is_empty()).then(|| parts.join(", "));
    let query = search_title(&parsed, title);
    Some(PresenceCard {
        details: Some(presence_text(&details, MAX_TEXT_CHARS))
            .filter(|details| !details.is_empty()),
        state,
        button: search_button(query),
    })
}

fn filename_card(path: &str) -> Option<PresenceCard> {
    let name = file_name(path);
    if name.is_empty() {
        return None;
    }
    let details = presence_text(name, MAX_TEXT_CHARS);
    Some(PresenceCard {
        details: (!details.is_empty()).then_some(details),
        state: None,
        button: search_button(strip_extension(name)),
    })
}

fn stream_card(
    title: &str,
    episode_number: Option<i32>,
    episode_title: &str,
    anilist_id: Option<i64>,
) -> PresenceCard {
    let details = presence_text(title, MAX_TEXT_CHARS);
    let episode_title = episode_title.trim();
    let state = if !episode_title.is_empty() {
        Some(format!("Серия: {episode_title}"))
    } else {
        episode_number.map(|number| format!("Серия {number}"))
    };
    let button = match anilist_id.filter(|id| *id != 0) {
        Some(id) => anilist_button(id),
        None => search_button(title),
    };
    PresenceCard {
        details: (!details.is_empty()).then_some(details),
        state,
        button,
    }
}

fn search_title<'a>(parsed: &'a MediaFileParse, fallback: &'a str) -> &'a str {
    let search = parsed.search_title.trim();
    if search.is_empty() { fallback } else { search }
}

fn file_name(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}

fn split_path(path: &str) -> (Option<&str>, &str) {
    match path.rsplit_once(['/', '\\']) {
        Some((dir, file)) => {
            let dir = (!dir.is_empty()).then_some(dir);
            (dir, file)
        }
        None => (None, path),
    }
}

fn strip_extension(name: &str) -> &str {
    match name.rfind('.') {
        Some(dot) if dot > 0 => &name[..dot],
        _ => name,
    }
}

fn anilist_anime_url(id: i64) -> String {
    format!("{ANILIST_ORIGIN}/anime/{id}")
}

fn anilist_search_url(title: &str) -> String {
    format!(
        "{ANILIST_ORIGIN}/search/anime?search={}",
        encode_uri_component(title)
    )
}

fn search_button(title: &str) -> Option<PresenceButton> {
    presence_button(BUTTON_SEARCH, &anilist_search_url(title))
}

fn anilist_button(id: i64) -> Option<PresenceButton> {
    presence_button(BUTTON_ANILIST, &anilist_anime_url(id))
}

fn presence_button(label: &str, url: &str) -> Option<PresenceButton> {
    let url = url.trim();
    if url.is_empty() || url.chars().count() > MAX_URL_CHARS || !url.starts_with("https://") {
        return None;
    }
    let label = presence_text(label, MAX_BUTTON_LABEL_CHARS);
    if label.is_empty() {
        return None;
    }
    Some(PresenceButton {
        label,
        url: url.to_string(),
    })
}

fn presence_text(value: &str, limit: usize) -> String {
    let collapsed = value.split_whitespace().collect::<Vec<_>>().join(" ");
    let count = collapsed.chars().count();
    if count <= limit {
        return collapsed;
    }
    if limit <= 3 {
        return collapsed.chars().take(limit).collect();
    }
    let mut truncated = collapsed.chars().take(limit - 3).collect::<String>();
    truncated.push_str("...");
    truncated
}

/// Matches `encodeURIComponent`: keeps unreserved marks and `!'()*`, encodes
/// every UTF-8 byte of everything else with uppercase hex.
fn encode_uri_component(value: &str) -> String {
    let mut encoded = String::with_capacity(value.len());
    for &byte in value.as_bytes() {
        if byte.is_ascii_alphanumeric()
            || matches!(
                byte,
                b'-' | b'_' | b'.' | b'!' | b'~' | b'*' | b'\'' | b'(' | b')'
            )
        {
            encoded.push(byte as char);
        } else {
            let _ = write!(&mut encoded, "%{byte:02X}");
        }
    }
    encoded
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    #[derive(Clone, Debug, PartialEq, Eq)]
    enum Event {
        Set(PresenceActivity),
        Clear,
    }

    #[derive(Clone, Default)]
    struct MockTransport {
        events: Rc<RefCell<Vec<Event>>>,
    }

    impl MockTransport {
        fn events(&self) -> Vec<Event> {
            self.events.borrow().clone()
        }

        fn sets(&self) -> Vec<PresenceActivity> {
            self.events
                .borrow()
                .iter()
                .filter_map(|event| match event {
                    Event::Set(activity) => Some(activity.clone()),
                    Event::Clear => None,
                })
                .collect()
        }

        fn clears(&self) -> usize {
            self.events
                .borrow()
                .iter()
                .filter(|event| matches!(event, Event::Clear))
                .count()
        }
    }

    impl PresenceTransport for MockTransport {
        fn set(&self, activity: PresenceActivity) {
            self.events.borrow_mut().push(Event::Set(activity));
        }

        fn clear(&self) {
            self.events.borrow_mut().push(Event::Clear);
        }
    }

    const LOCAL_EPISODE_1: &str = "D:/Library/Show/Show - 01.mkv";
    const LOCAL_EPISODE_2: &str = "D:/Library/Show/Show - 02.mkv";
    const PARSE_PATH: &str = "D:/Library/Show/S02/03. The Journey.mkv";

    fn enabled(parse_titles: bool) -> PresenceSettings {
        PresenceSettings {
            enabled: true,
            parse_titles,
        }
    }

    fn playing(position_seconds: f64, duration_seconds: f64) -> PresencePlayback {
        PresencePlayback {
            paused: false,
            eof: false,
            position_seconds,
            duration_seconds,
        }
    }

    fn local_presence(
        settings: PresenceSettings,
        transport: MockTransport,
    ) -> PlayerPresence<MockTransport> {
        PlayerPresence::new(settings, transport)
    }

    #[test]
    fn parsed_local_card_uses_title_episode_season_and_search_button() {
        let transport = MockTransport::default();
        let mut presence = local_presence(enabled(true), transport.clone());
        presence.set_media(Some(&PresenceMedia::Local(PARSE_PATH.into())), 0);
        presence.observe(playing(0.0, 0.0), 1_000);

        let sets = transport.sets();
        assert_eq!(sets.len(), 1);
        let activity = &sets[0];
        assert_eq!(activity.details.as_deref(), Some("Show"));
        assert_eq!(
            activity.state.as_deref(),
            Some("Сезон 2, Серия: The Journey")
        );
        assert_eq!(activity.activity_type, Some(WATCHING_TYPE));
        assert_eq!(activity.buttons.len(), 1);
        assert_eq!(activity.buttons[0].label, BUTTON_SEARCH);
        assert_eq!(
            activity.buttons[0].url,
            "https://anilist.co/search/anime?search=Show"
        );
        assert_eq!(activity.start_timestamp, None);
        assert_eq!(activity.end_timestamp, None);
    }

    #[test]
    fn privacy_off_uses_filename_and_strips_extension_for_search() {
        let transport = MockTransport::default();
        let mut presence = local_presence(enabled(false), transport.clone());
        presence.set_media(
            Some(&PresenceMedia::Local("C:/Anime/Frieren.mkv".into())),
            0,
        );
        presence.observe(playing(0.0, 0.0), 1_000);

        let sets = transport.sets();
        assert_eq!(sets.len(), 1);
        assert_eq!(sets[0].details.as_deref(), Some("Frieren.mkv"));
        assert_eq!(sets[0].state, None);
        assert_eq!(
            sets[0].buttons,
            vec![PresenceButton {
                label: BUTTON_SEARCH.into(),
                url: "https://anilist.co/search/anime?search=Frieren".into(),
            }]
        );

        presence.set_settings(enabled(true), 2_000);
        let sets = transport.sets();
        assert_eq!(sets.len(), 2);
        assert_eq!(sets[1].details.as_deref(), Some("Frieren"));
    }

    #[test]
    fn episode_change_replaces_the_card_without_clearing() {
        let transport = MockTransport::default();
        let mut presence = local_presence(enabled(true), transport.clone());
        presence.set_media(Some(&PresenceMedia::Local(LOCAL_EPISODE_1.into())), 0);
        presence.observe(playing(10.0, 1_440.0), 10_000);
        presence.set_media(Some(&PresenceMedia::Local(LOCAL_EPISODE_2.into())), 20_000);
        presence.observe(playing(20.0, 1_440.0), 20_000);

        let sets = transport.sets();
        assert_eq!(sets.len(), 2);
        assert_eq!(sets[0].details.as_deref(), Some("Show"));
        assert_eq!(sets[0].state.as_deref(), Some("Серия 1"));
        assert_eq!(sets[1].details.as_deref(), Some("Show"));
        assert_eq!(sets[1].state.as_deref(), Some("Серия 2"));
        assert_eq!(transport.clears(), 0);
        assert_eq!(transport.events().len(), 2);
    }

    #[test]
    fn pause_and_resume_update_immediately_and_drop_the_clock() {
        let transport = MockTransport::default();
        let mut presence = local_presence(enabled(true), transport.clone());
        presence.set_media(Some(&PresenceMedia::Local(LOCAL_EPISODE_1.into())), 0);
        presence.observe(playing(120.0, 1_440.0), 1_000_000);

        let first = transport.sets();
        assert_eq!(first.len(), 1);
        assert_eq!(first[0].start_timestamp, Some(880_000));
        assert_eq!(first[0].end_timestamp, Some(2_320_000));

        presence.observe(
            PresencePlayback {
                paused: true,
                ..playing(120.5, 1_440.0)
            },
            1_010_000,
        );
        let paused = transport.sets();
        assert_eq!(paused.len(), 2);
        assert_eq!(paused[1].state.as_deref(), Some("Серия 1 - Пауза"));
        assert_eq!(paused[1].start_timestamp, None);
        assert_eq!(paused[1].end_timestamp, None);

        presence.observe(playing(121.0, 1_440.0), 1_020_000);
        let resumed = transport.sets();
        assert_eq!(resumed.len(), 3);
        assert_eq!(resumed[2].state.as_deref(), Some("Серия 1"));
        assert_eq!(resumed[2].start_timestamp, Some(899_000));
        assert_eq!(resumed[2].end_timestamp, Some(2_339_000));
    }

    #[test]
    fn seek_reanchors_the_clock_and_ignores_progress_jitter() {
        let transport = MockTransport::default();
        let mut presence = local_presence(enabled(true), transport.clone());
        presence.set_media(Some(&PresenceMedia::Local(LOCAL_EPISODE_1.into())), 0);
        presence.observe(playing(120.0, 1_440.0), 1_000_000);

        // 800 ms anchor drift is below the 1.5 s tolerance.
        presence.observe(playing(120.2, 1_440.0), 1_001_000);
        assert_eq!(transport.sets().len(), 1);

        presence.observe(playing(600.0, 1_440.0), 1_002_000);
        let seeked = transport.sets();
        assert_eq!(seeked.len(), 2);
        assert_eq!(seeked[1].start_timestamp, Some(402_000));
        assert_eq!(seeked[1].end_timestamp, Some(1_842_000));

        // A following tick at the new position does not duplicate the card.
        presence.observe(playing(600.1, 1_440.0), 1_002_100);
        assert_eq!(transport.sets().len(), 2);
    }

    #[test]
    fn end_of_file_drops_the_clock() {
        let transport = MockTransport::default();
        let mut presence = local_presence(enabled(true), transport.clone());
        presence.set_media(Some(&PresenceMedia::Local(LOCAL_EPISODE_1.into())), 0);
        presence.observe(playing(1_430.0, 1_440.0), 2_000_000);
        presence.observe(
            PresencePlayback {
                eof: true,
                ..playing(1_440.0, 1_440.0)
            },
            2_010_000,
        );

        let sets = transport.sets();
        assert_eq!(sets.len(), 2);
        assert_eq!(sets[1].details.as_deref(), Some("Show"));
        assert_eq!(sets[1].state.as_deref(), Some("Серия 1"));
        assert_eq!(sets[1].start_timestamp, None);
        assert_eq!(sets[1].end_timestamp, None);
    }

    #[test]
    fn disabling_clears_once_and_ignores_updates_until_reenabled() {
        let transport = MockTransport::default();
        let mut presence = local_presence(enabled(true), transport.clone());
        presence.set_media(Some(&PresenceMedia::Local(LOCAL_EPISODE_1.into())), 0);
        presence.observe(playing(120.0, 1_440.0), 1_000_000);
        assert_eq!(transport.sets().len(), 1);

        presence.set_settings(
            PresenceSettings {
                enabled: false,
                parse_titles: true,
            },
            1_010_000,
        );
        assert_eq!(transport.clears(), 1);
        assert_eq!(transport.events().len(), 2);

        presence.observe(playing(121.0, 1_440.0), 1_020_000);
        presence.observe(
            PresencePlayback {
                paused: true,
                ..playing(121.0, 1_440.0)
            },
            1_030_000,
        );
        assert_eq!(transport.events().len(), 2);

        presence.set_settings(enabled(true), 1_040_000);
        let sets = transport.sets();
        assert_eq!(sets.len(), 2);
        assert_eq!(sets[1].state.as_deref(), Some("Серия 1 - Пауза"));
        assert_eq!(sets[1].start_timestamp, None);
    }

    #[test]
    fn opt_out_from_start_sends_nothing() {
        let transport = MockTransport::default();
        let mut presence = local_presence(PresenceSettings::default(), transport.clone());
        presence.set_media(Some(&PresenceMedia::Local(LOCAL_EPISODE_1.into())), 0);
        presence.observe(playing(120.0, 1_440.0), 1_000_000);
        presence.close();
        assert!(transport.events().is_empty());
    }

    #[test]
    fn close_and_drop_clear_the_active_card_once() {
        let transport = MockTransport::default();
        {
            let mut presence = local_presence(enabled(true), transport.clone());
            presence.set_media(Some(&PresenceMedia::Local(LOCAL_EPISODE_1.into())), 0);
            presence.observe(playing(120.0, 1_440.0), 1_000_000);
            presence.close();
            presence.close();
        }
        assert_eq!(transport.sets().len(), 1);
        assert_eq!(transport.clears(), 1);
        assert_eq!(transport.events().len(), 2);

        let dropped = MockTransport::default();
        {
            let mut presence = local_presence(enabled(true), dropped.clone());
            presence.set_media(Some(&PresenceMedia::Local(LOCAL_EPISODE_1.into())), 0);
            presence.observe(playing(120.0, 1_440.0), 1_000_000);
        }
        assert_eq!(dropped.sets().len(), 1);
        assert_eq!(dropped.clears(), 1);
    }

    #[test]
    fn stream_card_uses_stream_metadata_and_anilist_button() {
        let transport = MockTransport::default();
        let mut presence = local_presence(enabled(false), transport.clone());
        presence.set_media(
            Some(&PresenceMedia::Stream {
                title: "Sousou no Frieren".into(),
                episode_number: Some(12),
                episode_title: String::new(),
                anilist_id: Some(52991),
            }),
            0,
        );
        presence.observe(playing(0.0, 0.0), 1_000);

        let sets = transport.sets();
        assert_eq!(sets.len(), 1);
        assert_eq!(sets[0].details.as_deref(), Some("Sousou no Frieren"));
        assert_eq!(sets[0].state.as_deref(), Some("Серия 12"));
        assert_eq!(sets[0].activity_type, Some(WATCHING_TYPE));
        assert_eq!(
            sets[0].buttons,
            vec![PresenceButton {
                label: BUTTON_ANILIST.into(),
                url: "https://anilist.co/anime/52991".into(),
            }]
        );

        presence.observe(
            PresencePlayback {
                paused: true,
                ..playing(0.0, 0.0)
            },
            2_000,
        );
        let sets = transport.sets();
        assert_eq!(sets[1].state.as_deref(), Some("Серия 12 - Пауза"));
    }

    #[test]
    fn stream_episode_title_takes_precedence_and_search_falls_back_without_anilist_id() {
        let transport = MockTransport::default();
        let mut presence = local_presence(enabled(true), transport.clone());
        presence.set_media(
            Some(&PresenceMedia::Stream {
                title: "Frieren".into(),
                episode_number: Some(3),
                episode_title: "  The Journey  ".into(),
                anilist_id: None,
            }),
            0,
        );
        presence.observe(playing(0.0, 0.0), 1_000);
        let sets = transport.sets();
        assert_eq!(sets[0].state.as_deref(), Some("Серия: The Journey"));
        assert_eq!(
            sets[0].buttons[0].url,
            "https://anilist.co/search/anime?search=Frieren"
        );
    }

    #[test]
    fn presence_text_collapses_whitespace_and_truncates_at_character_limit() {
        assert_eq!(presence_text("  a\n b  ", MAX_TEXT_CHARS), "a b");
        let long = "я".repeat(MAX_TEXT_CHARS + 5);
        let truncated = presence_text(&long, MAX_TEXT_CHARS);
        assert_eq!(truncated.chars().count(), MAX_TEXT_CHARS);
        assert!(truncated.ends_with("..."));
        assert_eq!(presence_text("abcdef", 4), "a...");
    }

    #[test]
    fn timestamp_tolerance_requires_a_real_anchor_change() {
        let base = PresenceActivity {
            start_timestamp: Some(1_000_000),
            end_timestamp: Some(2_000_000),
            ..PresenceActivity::default()
        };
        let tiny = PresenceActivity {
            start_timestamp: Some(1_000_800),
            end_timestamp: Some(2_000_800),
            ..base.clone()
        };
        assert!(same_card(&base, &tiny));
        assert!(!presence_drifted(&base, &tiny));

        let moved = PresenceActivity {
            start_timestamp: Some(1_001_500),
            end_timestamp: Some(2_001_500),
            ..base.clone()
        };
        assert!(presence_drifted(&base, &moved));
    }

    #[test]
    fn from_state_publishes_only_ready_snapshots() {
        let mut state = PlaybackState {
            phase: PlaybackPhase::Opening,
            paused: Some(true),
            ..PlaybackState::default()
        };
        assert!(PresencePlayback::from_state(&state).is_none());
        state.phase = PlaybackPhase::Ready;
        state.paused = Some(false);
        state.duration_seconds = Some(1_440.0);
        state.position = Some(crate::PositionSample {
            seconds: 120.0,
            observed_at: std::time::Instant::now(),
        });
        let playback = PresencePlayback::from_state(&state).expect("ready snapshot");
        assert_eq!(playback.position_seconds, 120.0);
        assert_eq!(playback.duration_seconds, 1_440.0);
        assert!(!playback.paused);
    }
}
