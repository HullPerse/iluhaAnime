//! Toolkit-independent Windows System Media Transport Controls integration.
//!
//! The controller owns the SMTC state machine: episode metadata, playback
//! status, capabilities, timeline throttling and input validation. It has no
//! Tauri, GPUI or window dependency. The Windows transport binds it to one
//! HWND and forwards typed button and seek requests through a non-blocking
//! callback; tests use a mock transport.

use crate::state::{PlaybackPhase, PlaybackState, SeekWindow};
use media_parser::MediaParser;
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::WindowsSmtc;

/// Minimum interval between position-only timeline updates while playing.
pub const TIMELINE_INTERVAL: Duration = Duration::from_secs(1);
/// Seek step used by the SMTC fast-forward and rewind buttons.
pub const SEEK_STEP_SECONDS: f64 = 5.0;
/// A larger position jump is treated as a seek and published immediately.
const SEEK_JUMP_SECONDS: f64 = 1.5;

/// Opt-out switch. SMTC has no legacy user-facing setting, so the default is
/// on; a host can set `enabled = false` before opening or at runtime.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct SmtcSettings {
    pub enabled: bool,
}

impl Default for SmtcSettings {
    fn default() -> Self {
        Self { enabled: true }
    }
}

/// The media currently loaded in the player.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SmtcMedia {
    /// Local file path, parsed with the shared media parser.
    Local(String),
    /// Catalog/HLS stream metadata or a direct HTTP/radio preview.
    Stream {
        title: String,
        episode_number: Option<i32>,
        episode_title: String,
    },
}

/// Text shown by the Windows media flyout and lock screen.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SmtcMetadata {
    pub title: String,
    pub subtitle: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SmtcStatus {
    Changing,
    Stopped,
    Playing,
    Paused,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct SmtcCapabilities {
    pub play: bool,
    pub pause: bool,
    pub next: bool,
    pub previous: bool,
    pub fast_forward: bool,
    pub rewind: bool,
}

/// Timeline in seconds. An all-zero timeline means "not seekable / unknown".
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct SmtcTimeline {
    pub start: f64,
    pub end: f64,
    pub min_seek: f64,
    pub max_seek: f64,
    pub position: f64,
}

/// Raw input from the Windows transport, before validation against state.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum SmtcInput {
    Button(SmtcButton),
    Seek(f64),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SmtcButton {
    Play,
    Pause,
    Next,
    Previous,
    FastForward,
    Rewind,
}

/// Validated action for the player UI thread.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum SmtcAction {
    Play,
    Pause,
    Next,
    Previous,
    Seek(f64),
}

/// A playback snapshot reduced to the values SMTC needs.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SmtcObserve {
    pub phase: PlaybackPhase,
    pub paused: Option<bool>,
    pub eof: bool,
    pub seeking: bool,
    pub buffering: bool,
    pub live: bool,
    pub position: f64,
    pub duration: f64,
    pub seek_window: Option<SeekWindow>,
    pub can_previous: bool,
    pub can_next: bool,
}

impl SmtcObserve {
    pub fn from_state(state: &PlaybackState, can_previous: bool, can_next: bool) -> Self {
        Self {
            phase: state.phase,
            paused: state.paused,
            eof: state.eof,
            seeking: state.seeking,
            buffering: state.buffering,
            live: state.live,
            position: state.position.map_or(0.0, |sample| sample.seconds),
            duration: state.duration_seconds.unwrap_or(0.0),
            seek_window: state.seek_window(),
            can_previous,
            can_next,
        }
    }
}

/// The platform side of SMTC. `enable` creates/binds the session; `disable`
/// removes handlers, disables the controls and clears the display.
pub trait SmtcTransport {
    fn enable(&self);
    fn disable(&self);
    fn set_metadata(&self, metadata: &SmtcMetadata);
    fn set_status(&self, status: SmtcStatus);
    fn set_capabilities(&self, capabilities: &SmtcCapabilities);
    fn set_timeline(&self, timeline: &SmtcTimeline);
}

#[derive(Clone, Debug, Default, PartialEq)]
struct Applied {
    metadata: Option<SmtcMetadata>,
    status: Option<SmtcStatus>,
    capabilities: Option<SmtcCapabilities>,
    timeline: Option<SmtcTimeline>,
}

pub struct PlayerSmtc<T: SmtcTransport> {
    transport: T,
    parser: MediaParser,
    settings: SmtcSettings,
    media: Option<SmtcMedia>,
    metadata: Option<SmtcMetadata>,
    observed: Option<SmtcObserve>,
    status: Option<SmtcStatus>,
    capabilities: SmtcCapabilities,
    timeline: SmtcTimeline,
    last_timeline_emit: Option<Instant>,
    enabled: bool,
    closed: bool,
    applied: Applied,
}

impl<T: SmtcTransport> PlayerSmtc<T> {
    pub fn new(settings: SmtcSettings, transport: T) -> Self {
        Self {
            transport,
            parser: MediaParser::with_capacities(8, 8, 8, 8),
            settings,
            media: None,
            metadata: None,
            observed: None,
            status: None,
            capabilities: SmtcCapabilities::default(),
            timeline: SmtcTimeline::default(),
            last_timeline_emit: None,
            enabled: false,
            closed: false,
            applied: Applied::default(),
        }
    }

    pub fn settings(&self) -> SmtcSettings {
        self.settings
    }

    /// Live opt-out. Disabling tears the platform session down once; enabling
    /// republishes the current metadata and playback state.
    pub fn set_settings(&mut self, settings: SmtcSettings) {
        if self.settings == settings {
            return;
        }
        self.settings = settings;
        self.sync();
    }

    /// Replace the media. Source changes publish the new metadata immediately
    /// and reset playback/timeline until the first state of the new source.
    pub fn set_media(&mut self, media: Option<&SmtcMedia>) {
        let metadata = media.and_then(|media| self.build_metadata(media));
        self.media = media.cloned();
        self.metadata = metadata;
        self.reset_playback();
        self.sync();
    }

    /// A new load of the same source (quality/voice/device/retry). Keep the
    /// metadata, but hide stale transport controls and timeline until ready.
    pub fn loading(&mut self) {
        if self.closed || self.metadata.is_none() {
            return;
        }
        self.reset_playback();
        self.sync();
    }

    fn reset_playback(&mut self) {
        self.observed = None;
        self.status = Some(SmtcStatus::Changing);
        self.capabilities = SmtcCapabilities::default();
        self.timeline = SmtcTimeline::default();
        self.last_timeline_emit = None;
    }

    /// Feed a snapshot from the engine observer. Not called by polling.
    pub fn observe(&mut self, observe: SmtcObserve, now: Instant) {
        if self.closed {
            return;
        }
        let previous = self.observed;
        let status = status_for(observe);
        let capabilities = capabilities_for(observe);
        let timeline = timeline_for(observe);
        let status_changed = self.status != Some(status);
        let capabilities_changed = self.capabilities != capabilities;
        let phase_changed = previous.is_none_or(|previous| {
            (
                previous.phase,
                previous.paused,
                previous.eof,
                previous.seeking,
                previous.buffering,
                previous.live,
            ) != (
                observe.phase,
                observe.paused,
                observe.eof,
                observe.seeking,
                observe.buffering,
                observe.live,
            )
        });
        let timeline_jump = (timeline.position - self.timeline.position).abs() >= SEEK_JUMP_SECONDS;
        let due = self
            .last_timeline_emit
            .is_none_or(|at| now.saturating_duration_since(at) >= TIMELINE_INTERVAL);
        let emit_timeline =
            status_changed || capabilities_changed || phase_changed || timeline_jump || due;

        self.observed = Some(observe);
        self.status = Some(status);
        self.capabilities = capabilities;
        if emit_timeline {
            self.timeline = timeline;
            self.last_timeline_emit = Some(now);
        }
        self.sync();
    }

    /// Validate raw input from the Windows transport against the last
    /// observed state. Returns an action only when it is currently valid.
    pub fn input(&self, input: SmtcInput) -> Option<SmtcAction> {
        if self.closed || !self.settings.enabled || self.metadata.is_none() {
            return None;
        }
        match input {
            SmtcInput::Button(SmtcButton::Play) => {
                self.capabilities.play.then_some(SmtcAction::Play)
            }
            SmtcInput::Button(SmtcButton::Pause) => {
                self.capabilities.pause.then_some(SmtcAction::Pause)
            }
            SmtcInput::Button(SmtcButton::Next) => {
                self.capabilities.next.then_some(SmtcAction::Next)
            }
            SmtcInput::Button(SmtcButton::Previous) => {
                self.capabilities.previous.then_some(SmtcAction::Previous)
            }
            SmtcInput::Button(SmtcButton::FastForward) => self.seek_relative(SEEK_STEP_SECONDS),
            SmtcInput::Button(SmtcButton::Rewind) => self.seek_relative(-SEEK_STEP_SECONDS),
            SmtcInput::Seek(seconds) => self.seek_to(seconds),
        }
    }

    fn seek_relative(&self, delta: f64) -> Option<SmtcAction> {
        if !self.capabilities.fast_forward && !self.capabilities.rewind {
            return None;
        }
        let position = self.observed?.position;
        self.seek_to(position + delta)
    }

    fn seek_to(&self, seconds: f64) -> Option<SmtcAction> {
        if !self.capabilities.fast_forward && !self.capabilities.rewind {
            return None;
        }
        if !seconds.is_finite() {
            return None;
        }
        let observe = self.observed?;
        if observe.phase != PlaybackPhase::Ready {
            return None;
        }
        let range = observe.seek_window?;
        if !range.start.is_finite() || !range.end.is_finite() || range.end <= range.start {
            return None;
        }
        Some(SmtcAction::Seek(seconds.clamp(range.start, range.end)))
    }

    /// Clear the platform session and stop accepting updates/input.
    pub fn close(&mut self) {
        if self.closed {
            return;
        }
        self.closed = true;
        self.media = None;
        self.metadata = None;
        self.observed = None;
        self.sync();
    }

    fn sync(&mut self) {
        let active = self.settings.enabled && !self.closed && self.metadata.is_some();
        if !active {
            if self.enabled {
                self.transport.disable();
                self.enabled = false;
                self.applied = Applied::default();
            }
            return;
        }
        if !self.enabled {
            self.transport.enable();
            self.enabled = true;
            self.applied = Applied::default();
        }
        let Some(metadata) = self.metadata.clone() else {
            return;
        };
        if self.applied.metadata.as_ref() != Some(&metadata) {
            self.transport.set_metadata(&metadata);
            self.applied.metadata = Some(metadata);
        }
        let status = self.status.unwrap_or(SmtcStatus::Changing);
        if self.applied.status != Some(status) {
            self.transport.set_status(status);
            self.applied.status = Some(status);
        }
        if self.applied.capabilities != Some(self.capabilities) {
            self.transport.set_capabilities(&self.capabilities);
            self.applied.capabilities = Some(self.capabilities);
        }
        if self.applied.timeline != Some(self.timeline) {
            self.transport.set_timeline(&self.timeline);
            self.applied.timeline = Some(self.timeline);
        }
    }

    fn build_metadata(&mut self, media: &SmtcMedia) -> Option<SmtcMetadata> {
        match media {
            SmtcMedia::Local(path) => local_metadata(&mut self.parser, path),
            SmtcMedia::Stream {
                title,
                episode_number,
                episode_title,
            } => stream_metadata(title, *episode_number, episode_title),
        }
    }
}

impl<T: SmtcTransport> Drop for PlayerSmtc<T> {
    fn drop(&mut self) {
        self.close();
    }
}

fn status_for(observe: SmtcObserve) -> SmtcStatus {
    match observe.phase {
        PlaybackPhase::Ready => {
            if observe.paused == Some(true) || observe.eof {
                SmtcStatus::Paused
            } else if observe.paused == Some(false) {
                SmtcStatus::Playing
            } else {
                SmtcStatus::Changing
            }
        }
        PlaybackPhase::Opening | PlaybackPhase::Recovering => SmtcStatus::Changing,
        PlaybackPhase::Failed | PlaybackPhase::Closed => SmtcStatus::Stopped,
    }
}

fn capabilities_for(observe: SmtcObserve) -> SmtcCapabilities {
    if observe.phase != PlaybackPhase::Ready {
        return SmtcCapabilities::default();
    }
    let paused = observe.paused == Some(true) || observe.eof;
    let seekable = observe.seek_window.is_some_and(|range| {
        range.start.is_finite() && range.end.is_finite() && range.end > range.start
    });
    SmtcCapabilities {
        play: paused,
        pause: !paused,
        next: observe.can_next,
        previous: observe.can_previous,
        fast_forward: seekable,
        rewind: seekable,
    }
}

fn timeline_for(observe: SmtcObserve) -> SmtcTimeline {
    if observe.phase != PlaybackPhase::Ready {
        return SmtcTimeline::default();
    }
    let Some(range) = observe.seek_window.filter(|range| {
        range.start.is_finite() && range.end.is_finite() && range.end > range.start
    }) else {
        return SmtcTimeline::default();
    };
    let position = if observe.position.is_finite() {
        observe.position.clamp(range.start, range.end)
    } else {
        range.start
    };
    SmtcTimeline {
        start: range.start,
        end: range.end,
        min_seek: range.start,
        max_seek: range.end,
        position,
    }
}

fn local_metadata(parser: &mut MediaParser, path: &str) -> Option<SmtcMetadata> {
    if path.is_empty() {
        return None;
    }
    let parsed = parser.parse_path_shared(path);
    let parsed_title = clean_text(parsed.title.trim());
    if parsed_title.is_empty() {
        let name = clean_text(file_name(path));
        return (!name.is_empty()).then_some(SmtcMetadata {
            title: name,
            subtitle: None,
        });
    }
    let season = parsed
        .season
        .or_else(|| {
            let (dir, _) = split_path(path);
            dir.and_then(|dir| parser.directory_season(dir))
        })
        .filter(|season| *season != u32::MAX && *season != 0);
    let title = match parsed
        .arc
        .as_deref()
        .map(str::trim)
        .filter(|arc| !arc.is_empty())
    {
        Some(arc) => clean_text(&format!("{parsed_title}: {arc}")),
        None => parsed_title,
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
        .map(str::trim)
        .filter(|title| !title.is_empty());
    let mut parts = Vec::new();
    if let Some(season) = season {
        parts.push(format!("Сезон {season}"));
    }
    match (episode_number, episode_title) {
        (_, Some(title)) => parts.push(format!("Серия: {}", clean_text(title))),
        (Some(number), None) => parts.push(format!("Серия {number}")),
        (None, None) => {}
    }
    Some(SmtcMetadata {
        title,
        subtitle: (!parts.is_empty()).then(|| parts.join(", ")),
    })
}

fn stream_metadata(
    title: &str,
    episode_number: Option<i32>,
    episode_title: &str,
) -> Option<SmtcMetadata> {
    let title = clean_text(title);
    if title.is_empty() {
        return None;
    }
    let episode_title = clean_text(episode_title);
    let subtitle = if !episode_title.is_empty() {
        Some(format!("Серия: {episode_title}"))
    } else {
        episode_number.map(|number| format!("Серия {number}"))
    };
    Some(SmtcMetadata { title, subtitle })
}

fn clean_text(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ")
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    #[derive(Clone, Debug, PartialEq)]
    enum Event {
        Enable,
        Disable,
        Metadata(SmtcMetadata),
        Status(SmtcStatus),
        Capabilities(SmtcCapabilities),
        Timeline(SmtcTimeline),
    }

    #[derive(Clone, Default)]
    struct MockTransport {
        events: Rc<RefCell<Vec<Event>>>,
    }

    impl MockTransport {
        fn events(&self) -> Vec<Event> {
            self.events.borrow().clone()
        }

        fn count(&self, matches: impl Fn(&Event) -> bool) -> usize {
            self.events
                .borrow()
                .iter()
                .filter(|event| matches(event))
                .count()
        }

        fn timelines(&self) -> Vec<SmtcTimeline> {
            self.events
                .borrow()
                .iter()
                .filter_map(|event| match event {
                    Event::Timeline(timeline) => Some(*timeline),
                    _ => None,
                })
                .collect()
        }
    }

    impl SmtcTransport for MockTransport {
        fn enable(&self) {
            self.events.borrow_mut().push(Event::Enable);
        }

        fn disable(&self) {
            self.events.borrow_mut().push(Event::Disable);
        }

        fn set_metadata(&self, metadata: &SmtcMetadata) {
            self.events
                .borrow_mut()
                .push(Event::Metadata(metadata.clone()));
        }

        fn set_status(&self, status: SmtcStatus) {
            self.events.borrow_mut().push(Event::Status(status));
        }

        fn set_capabilities(&self, capabilities: &SmtcCapabilities) {
            self.events
                .borrow_mut()
                .push(Event::Capabilities(*capabilities));
        }

        fn set_timeline(&self, timeline: &SmtcTimeline) {
            self.events.borrow_mut().push(Event::Timeline(*timeline));
        }
    }

    const LOCAL_EPISODE_1: &str = "D:/Library/Show/Show - 01.mkv";
    const LOCAL_EPISODE_2: &str = "D:/Library/Show/Show - 02.mkv";
    const PARSE_PATH: &str = "D:/Library/Show/S02/03. The Journey.mkv";

    fn enabled(enabled: bool) -> SmtcSettings {
        SmtcSettings { enabled }
    }

    fn local_controller(
        settings: SmtcSettings,
        transport: MockTransport,
    ) -> PlayerSmtc<MockTransport> {
        PlayerSmtc::new(settings, transport)
    }

    fn ready(position: f64, duration: f64) -> SmtcObserve {
        SmtcObserve {
            phase: PlaybackPhase::Ready,
            paused: Some(false),
            eof: false,
            seeking: false,
            buffering: false,
            live: false,
            position,
            duration,
            seek_window: Some(SeekWindow {
                start: 0.0,
                end: duration,
            }),
            can_previous: false,
            can_next: true,
        }
    }

    #[test]
    fn local_metadata_uses_parsed_title_season_and_episode() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(PARSE_PATH.into())));

        let events = transport.events();
        assert_eq!(events[0], Event::Enable);
        assert_eq!(
            events[1],
            Event::Metadata(SmtcMetadata {
                title: "Show".into(),
                subtitle: Some("Сезон 2, Серия: The Journey".into()),
            })
        );
        smtc.observe(ready(0.0, 0.0), Instant::now());
    }

    #[test]
    fn local_metadata_extracts_numbered_episode_and_falls_back_to_file_name() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        assert_eq!(
            transport.events()[1],
            Event::Metadata(SmtcMetadata {
                title: "Show".into(),
                subtitle: Some("Серия 1".into()),
            })
        );

        smtc.set_media(Some(&SmtcMedia::Local("D:/Library/clip.mkv".into())));
        assert!(matches!(
            transport.events().last(),
            Some(Event::Metadata(SmtcMetadata { title, .. })) if title == "clip"
        ));
    }

    #[test]
    fn stream_metadata_prefers_episode_title_and_falls_back_to_number() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Stream {
            title: "Catalog fixture".into(),
            episode_number: Some(5),
            episode_title: "Presence probe".into(),
        }));
        assert_eq!(
            transport.events()[1],
            Event::Metadata(SmtcMetadata {
                title: "Catalog fixture".into(),
                subtitle: Some("Серия: Presence probe".into()),
            })
        );

        smtc.set_media(Some(&SmtcMedia::Stream {
            title: "Catalog fixture".into(),
            episode_number: Some(5),
            episode_title: String::new(),
        }));
        assert_eq!(
            transport.events().last(),
            Some(&Event::Metadata(SmtcMetadata {
                title: "Catalog fixture".into(),
                subtitle: Some("Серия 5".into()),
            }))
        );
    }

    #[test]
    fn playing_state_publishes_status_capabilities_and_timeline() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        let mut observe = ready(10.0, 100.0);
        observe.can_next = true;
        observe.can_previous = true;
        smtc.observe(observe, Instant::now());

        let events = transport.events();
        assert!(matches!(
            events.last(),
            Some(Event::Timeline(SmtcTimeline {
                start: 0.0,
                end: 100.0,
                min_seek: 0.0,
                max_seek: 100.0,
                position: 10.0,
            }))
        ));
        assert!(events.contains(&Event::Status(SmtcStatus::Playing)));
        assert!(events.contains(&Event::Capabilities(SmtcCapabilities {
            play: false,
            pause: true,
            next: true,
            previous: true,
            fast_forward: true,
            rewind: true,
        })));
    }

    #[test]
    fn timeline_updates_are_throttled_but_pause_and_seek_publish_immediately() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        let start = Instant::now();
        smtc.observe(ready(10.0, 100.0), start);
        let initial = transport.timelines().len();
        assert_eq!(transport.timelines().last().unwrap().position, 10.0);

        smtc.observe(ready(10.5, 100.0), start + Duration::from_millis(500));
        assert_eq!(transport.timelines().len(), initial);

        smtc.observe(ready(11.0, 100.0), start + Duration::from_millis(1000));
        assert_eq!(transport.timelines().len(), initial + 1);
        assert_eq!(transport.timelines()[initial].position, 11.0);

        let mut paused = ready(11.0, 100.0);
        paused.paused = Some(true);
        smtc.observe(paused, start + Duration::from_millis(1100));
        // The timeline did not change, so pausing only publishes status/capabilities.
        assert_eq!(transport.timelines().len(), initial + 1);
        assert!(
            transport
                .events()
                .contains(&Event::Status(SmtcStatus::Paused))
        );

        let seeked = ready(60.0, 100.0);
        smtc.observe(seeked, start + Duration::from_millis(1200));
        assert_eq!(transport.timelines().len(), initial + 2);
        assert_eq!(transport.timelines()[initial + 1].position, 60.0);
    }

    #[test]
    fn input_is_validated_against_capabilities_and_clamped_to_seek_window() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        assert_eq!(smtc.input(SmtcInput::Button(SmtcButton::Play)), None);

        smtc.observe(ready(50.0, 100.0), Instant::now());
        assert_eq!(smtc.input(SmtcInput::Button(SmtcButton::Play)), None);
        assert_eq!(
            smtc.input(SmtcInput::Button(SmtcButton::Pause)),
            Some(SmtcAction::Pause)
        );
        assert_eq!(
            smtc.input(SmtcInput::Button(SmtcButton::Next)),
            Some(SmtcAction::Next)
        );
        assert_eq!(smtc.input(SmtcInput::Button(SmtcButton::Previous)), None);
        assert_eq!(
            smtc.input(SmtcInput::Button(SmtcButton::FastForward)),
            Some(SmtcAction::Seek(55.0))
        );
        assert_eq!(
            smtc.input(SmtcInput::Button(SmtcButton::Rewind)),
            Some(SmtcAction::Seek(45.0))
        );
        assert_eq!(
            smtc.input(SmtcInput::Seek(500.0)),
            Some(SmtcAction::Seek(100.0))
        );
        assert_eq!(
            smtc.input(SmtcInput::Seek(-20.0)),
            Some(SmtcAction::Seek(0.0))
        );
        assert_eq!(smtc.input(SmtcInput::Seek(f64::NAN)), None);

        let mut paused = ready(80.0, 100.0);
        paused.paused = Some(true);
        paused.eof = false;
        smtc.observe(paused, Instant::now());
        assert_eq!(
            smtc.input(SmtcInput::Button(SmtcButton::Play)),
            Some(SmtcAction::Play)
        );
        assert_eq!(smtc.input(SmtcInput::Button(SmtcButton::Pause)), None);
        assert_eq!(
            smtc.input(SmtcInput::Button(SmtcButton::FastForward)),
            Some(SmtcAction::Seek(85.0))
        );
    }

    #[test]
    fn live_seek_window_limits_requests() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        let observe = SmtcObserve {
            phase: PlaybackPhase::Ready,
            paused: Some(false),
            eof: false,
            seeking: false,
            buffering: false,
            live: true,
            position: 120.0,
            duration: 0.0,
            seek_window: Some(SeekWindow {
                start: 100.0,
                end: 160.0,
            }),
            can_previous: false,
            can_next: false,
        };
        smtc.observe(observe, Instant::now());
        assert_eq!(
            smtc.input(SmtcInput::Seek(200.0)),
            Some(SmtcAction::Seek(160.0))
        );
        assert_eq!(
            smtc.input(SmtcInput::Seek(50.0)),
            Some(SmtcAction::Seek(100.0))
        );
        assert_eq!(
            transport.timelines().last().copied(),
            Some(SmtcTimeline {
                start: 100.0,
                end: 160.0,
                min_seek: 100.0,
                max_seek: 160.0,
                position: 120.0,
            })
        );
    }

    #[test]
    fn source_change_replaces_metadata_and_clears_stale_playback() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        smtc.observe(ready(30.0, 100.0), Instant::now());
        let before = transport.events().len();

        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_2.into())));
        let events = transport.events();
        let changed = &events[before..];
        assert!(changed.contains(&Event::Metadata(SmtcMetadata {
            title: "Show".into(),
            subtitle: Some("Серия 2".into()),
        })));
        assert!(changed.contains(&Event::Status(SmtcStatus::Changing)));
        assert!(changed.contains(&Event::Capabilities(SmtcCapabilities::default())));
        assert!(changed.contains(&Event::Timeline(SmtcTimeline::default())));
        assert_eq!(smtc.input(SmtcInput::Button(SmtcButton::Pause)), None);

        // Metadata is not duplicated, and the new source takes over the session.
        let before = transport.events().len();
        smtc.observe(ready(2.0, 80.0), Instant::now());
        let changed = &transport.events()[before..];
        assert!(!changed.contains(&Event::Enable));
        assert!(
            !changed
                .iter()
                .any(|event| matches!(event, Event::Metadata(_)))
        );
        assert!(changed.contains(&Event::Status(SmtcStatus::Playing)));
        assert!(changed.contains(&Event::Timeline(SmtcTimeline {
            start: 0.0,
            end: 80.0,
            min_seek: 0.0,
            max_seek: 80.0,
            position: 2.0,
        })));
    }

    #[test]
    fn failed_playback_disables_controls_and_clears_timeline() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        smtc.observe(ready(30.0, 100.0), Instant::now());

        let failed = SmtcObserve {
            phase: PlaybackPhase::Failed,
            ..ready(30.0, 100.0)
        };
        smtc.observe(failed, Instant::now());
        let events = transport.events();
        assert!(events.contains(&Event::Status(SmtcStatus::Stopped)));
        assert_eq!(
            events.last(),
            Some(&Event::Timeline(SmtcTimeline::default()))
        );
        assert!(
            events.iter().rev().find_map(|event| match event {
                Event::Capabilities(capabilities) => Some(*capabilities),
                _ => None,
            }) == Some(SmtcCapabilities::default())
        );
        assert_eq!(smtc.input(SmtcInput::Button(SmtcButton::Play)), None);

        let before = transport.events().len();
        smtc.observe(ready(1.0, 100.0), Instant::now());
        assert!(transport.events()[before..].contains(&Event::Status(SmtcStatus::Playing)));
    }

    #[test]
    fn disabling_tears_down_once_and_reenabling_republishes_current_state() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        let mut paused = ready(40.0, 100.0);
        paused.paused = Some(true);
        smtc.observe(paused, Instant::now());
        assert_eq!(transport.count(|event| *event == Event::Disable), 0);

        smtc.set_settings(enabled(false));
        assert_eq!(transport.count(|event| *event == Event::Disable), 1);
        let after_disable = transport.events().len();
        smtc.observe(ready(41.0, 100.0), Instant::now() + Duration::from_secs(2));
        assert_eq!(smtc.input(SmtcInput::Button(SmtcButton::Next)), None);
        assert_eq!(transport.events().len(), after_disable);
        smtc.set_settings(enabled(false));
        smtc.loading();
        assert_eq!(transport.events().len(), after_disable);

        smtc.observe(paused, Instant::now() + Duration::from_secs(3));
        smtc.set_settings(enabled(true));
        let events = transport.events();
        assert_eq!(events[after_disable], Event::Enable);
        assert!(
            events[after_disable..].contains(&Event::Metadata(SmtcMetadata {
                title: "Show".into(),
                subtitle: Some("Серия 1".into()),
            }))
        );
        assert!(events[after_disable..].contains(&Event::Status(SmtcStatus::Paused)));
        assert_eq!(
            smtc.input(SmtcInput::Button(SmtcButton::Play)),
            Some(SmtcAction::Play)
        );
    }

    #[test]
    fn opt_out_from_start_sends_nothing_until_enabled() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(false), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        smtc.observe(ready(10.0, 100.0), Instant::now());
        assert_eq!(smtc.input(SmtcInput::Seek(20.0)), None);
        smtc.loading();
        smtc.close();
        assert!(transport.events().is_empty());

        let mut smtc = local_controller(enabled(false), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        smtc.observe(ready(10.0, 100.0), Instant::now());
        smtc.set_settings(enabled(true));
        assert_eq!(transport.events()[0], Event::Enable);
        assert!(
            transport
                .events()
                .iter()
                .any(|event| matches!(event, Event::Metadata(_)))
        );
        assert!(
            transport
                .events()
                .contains(&Event::Status(SmtcStatus::Playing))
        );
    }

    #[test]
    fn close_disables_once_and_ignores_later_updates() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        smtc.observe(ready(10.0, 100.0), Instant::now());
        smtc.close();
        assert_eq!(transport.count(|event| *event == Event::Disable), 1);
        let after_close = transport.events().len();
        smtc.close();
        smtc.observe(ready(20.0, 100.0), Instant::now() + Duration::from_secs(2));
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_2.into())));
        assert_eq!(transport.events().len(), after_close);
        drop(smtc);
        assert_eq!(transport.events().len(), after_close);
    }

    #[test]
    fn dropping_an_active_controller_disables_the_session() {
        let transport = MockTransport::default();
        {
            let mut smtc = local_controller(enabled(true), transport.clone());
            smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
            smtc.observe(ready(10.0, 100.0), Instant::now());
        }
        assert_eq!(transport.count(|event| *event == Event::Disable), 1);
    }

    #[test]
    fn loading_keeps_metadata_but_hides_stale_controls() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        smtc.observe(ready(30.0, 100.0), Instant::now());
        let before = transport.events().len();
        smtc.loading();
        let changed = &transport.events()[before..];
        assert!(
            !changed
                .iter()
                .any(|event| matches!(event, Event::Metadata(_)))
        );
        assert!(changed.contains(&Event::Status(SmtcStatus::Changing)));
        assert!(changed.contains(&Event::Capabilities(SmtcCapabilities::default())));
        assert!(changed.contains(&Event::Timeline(SmtcTimeline::default())));
        assert_eq!(smtc.input(SmtcInput::Button(SmtcButton::Pause)), None);
    }

    #[test]
    fn observe_mapping_uses_engine_state_and_neighbors() {
        let state = PlaybackState {
            phase: PlaybackPhase::Ready,
            paused: Some(false),
            eof: false,
            position: Some(crate::PositionSample {
                seconds: 12.0,
                observed_at: Instant::now(),
            }),
            duration_seconds: Some(120.0),
            ..PlaybackState::default()
        };
        let observe = SmtcObserve::from_state(&state, true, false);
        assert_eq!(observe.position, 12.0);
        assert_eq!(observe.duration, 120.0);
        assert_eq!(
            observe.seek_window,
            Some(SeekWindow {
                start: 0.0,
                end: 120.0
            })
        );
        assert!(observe.can_previous);
        assert!(!observe.can_next);
    }

    #[test]
    fn clearing_media_tears_down_and_new_media_reenables_the_session() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.set_media(Some(&SmtcMedia::Local(LOCAL_EPISODE_1.into())));
        smtc.observe(ready(10.0, 100.0), Instant::now());
        smtc.set_media(None);
        assert_eq!(transport.count(|event| *event == Event::Disable), 1);
        assert_eq!(smtc.input(SmtcInput::Button(SmtcButton::Pause)), None);
        let after_clear = transport.events().len();

        smtc.set_media(Some(&SmtcMedia::Stream {
            title: "Catalog fixture".into(),
            episode_number: Some(5),
            episode_title: String::new(),
        }));
        let events = transport.events();
        assert_eq!(events[after_clear], Event::Enable);
        assert_eq!(
            events[after_clear + 1],
            Event::Metadata(SmtcMetadata {
                title: "Catalog fixture".into(),
                subtitle: Some("Серия 5".into()),
            })
        );
        assert!(!events[after_clear..].contains(&Event::Disable));
    }

    #[test]
    fn no_media_never_creates_a_platform_session() {
        let transport = MockTransport::default();
        let mut smtc = local_controller(enabled(true), transport.clone());
        smtc.loading();
        smtc.observe(ready(0.0, 100.0), Instant::now());
        smtc.set_settings(enabled(false));
        smtc.set_settings(enabled(true));
        smtc.close();
        assert!(transport.events().is_empty());
    }
}
