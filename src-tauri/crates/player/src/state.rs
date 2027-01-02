use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::Instant;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum PlaybackPhase {
    #[default]
    Opening,
    Ready,
    Recovering,
    Failed,
    Closed,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PositionSample {
    pub seconds: f64,
    pub observed_at: Instant,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TrackSelection {
    Off,
    Automatic,
    Id(i64),
    External(ExternalTrack),
}

/// A stream in a caller-supplied sidecar list, scoped to one playback session.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExternalTrack {
    pub file: usize,
    pub stream: usize,
}

#[derive(Clone, Debug, Default)]
pub struct LocalSidecars {
    pub audio: Vec<String>,
    pub subtitles: Vec<String>,
}

#[derive(Clone, Debug, Default)]
pub struct HlsOptions {
    pub headers: String,
    pub proxy: String,
    /// An empty alternate value requests a direct connection.
    pub alternate_proxy: Option<String>,
    pub audio_language: String,
    pub subtitle_language: String,
    pub voice_id: String,
    pub local_playlist: bool,
    pub bitrate: Option<u64>,
}

#[derive(Clone, Debug, Default)]
pub struct HttpOptions {
    pub headers: String,
    pub proxy: String,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct OutputSettings {
    pub profile: PlaybackProfile,
    pub stream_buffer: StreamBuffer,
    pub audio_device: String,
    pub loudnorm: bool,
    pub fade_seconds: u8,
    pub audio_language: String,
    pub subtitle_language: String,
    pub subtitle_font: String,
    pub subtitle_size: Option<u16>,
    pub subtitle_color: String,
    pub subtitle_background: String,
    pub subtitle_box: bool,
    pub picture: PictureSettings,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct PictureSettings {
    pub brightness: i16,
    pub contrast: i16,
    pub saturation: i16,
    pub hue: i16,
    pub deband: bool,
    pub target_prim: String,
    pub target_trc: String,
    pub target_peak: Option<u16>,
    pub hdr_compute_peak: bool,
}

#[derive(Debug, Serialize)]
pub struct AudioDevice {
    pub name: String,
    pub description: String,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PlaybackProfile {
    #[default]
    Basic,
    Speed,
    Quality,
}

impl PlaybackProfile {
    pub fn readahead(self) -> f64 {
        #[derive(Deserialize)]
        struct Profiles {
            #[serde(rename = "PLAYER_PROFILES")]
            profiles: std::collections::BTreeMap<PlaybackProfile, Profile>,
        }
        #[derive(Deserialize)]
        struct Profile {
            options: Readahead,
        }
        #[derive(Deserialize)]
        struct Readahead {
            #[serde(rename = "demuxer-readahead-secs")]
            seconds: f64,
        }
        static PROFILES: std::sync::LazyLock<Profiles> = std::sync::LazyLock::new(|| {
            serde_json::from_str(include_str!(
                "../../../../src/config/settings/profiles.data.json"
            ))
            .expect("valid player profiles")
        });
        PROFILES.profiles[&self].options.seconds.clamp(0.1, 30.0)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum StreamBuffer {
    #[default]
    Standard,
    Extended,
}

impl StreamBuffer {
    pub const fn seconds(self) -> u8 {
        match self {
            Self::Standard => 30,
            Self::Extended => 60,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProviderSubtitle {
    pub id: String,
    pub path: String,
    pub label: String,
    pub language: String,
}

impl TrackSelection {
    pub(crate) fn parse(text: &str) -> Option<Self> {
        match text {
            "no" => Some(Self::Off),
            "auto" => Some(Self::Automatic),
            value => value.parse::<i64>().ok().filter(|id| *id > 0).map(Self::Id),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct TrackIdentity {
    pub(crate) language: String,
    pub(crate) title: String,
    pub(crate) roles: TrackRoles,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct TrackRoles {
    pub forced: bool,
    pub hearing_impaired: bool,
    pub visual_impaired: bool,
    pub commentary: bool,
    pub original: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TrackPreference {
    Off,
    Automatic,
    Match(TrackIdentity),
    LegacyKey(String),
}

#[derive(Clone, Copy, Debug)]
pub struct TimelinePosition {
    pub seconds: f64,
    pub duration: f64,
}

/// Preferences from another release of the same episode, with optional verified timeline progress.
#[derive(Clone, Default)]
pub struct ReleaseResume {
    pub audio: Option<TrackPreference>,
    pub subtitles: Option<TrackPreference>,
    pub position: Option<TimelinePosition>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SeekWindow {
    pub start: f64,
    pub end: f64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct StreamChoice {
    pub voice_id: String,
    pub quality: String,
}

#[cfg(feature = "ui-host")]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RadioRendition {
    pub index: usize,
    pub bitrate: u16,
    pub selected: bool,
}

#[cfg(feature = "ui-host")]
#[derive(Clone, Debug, Default, PartialEq)]
pub struct StreamStatistics {
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub fps: Option<f64>,
    pub dropped: Option<i64>,
    pub cached_bytes: Option<i64>,
    pub buffering_percent: Option<i64>,
    pub cache_idle: bool,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct PlaybackState {
    pub phase: PlaybackPhase,
    pub paused: Option<bool>,
    pub seeking: bool,
    pub eof: bool,
    pub position: Option<PositionSample>,
    pub duration_seconds: Option<f64>,
    pub buffered_ahead_seconds: Option<f64>,
    pub cache_bytes_per_second: Option<f64>,
    pub live: bool,
    pub live_window: Option<SeekWindow>,
    pub buffering: bool,
    pub icy_title: Option<Arc<str>>,
    pub speed: Option<f64>,
    pub volume: Option<f64>,
    pub muted: Option<bool>,
    pub audio_delay: Option<f64>,
    pub subtitle_delay: Option<f64>,
    pub audio: Option<TrackSelection>,
    pub subtitles: Option<TrackSelection>,
    pub provider_subtitle: Option<Arc<ProviderSubtitle>>,
    pub stream_choice: Option<Arc<StreamChoice>>,
    pub audio_identity: Option<Arc<TrackIdentity>>,
    pub subtitle_identity: Option<Arc<TrackIdentity>>,
    #[cfg(feature = "ui-host")]
    pub media_info: Option<Arc<MediaInfo>>,
    #[cfg(feature = "ui-host")]
    pub statistics: Option<StreamStatistics>,
    #[cfg(feature = "ui-host")]
    pub radio_renditions: Option<Arc<[RadioRendition]>>,
}

impl PlaybackState {
    pub fn seek_window(&self) -> Option<SeekWindow> {
        if self.live {
            return self.live_window;
        }
        self.duration_seconds
            .filter(|duration| *duration > 0.0)
            .map(|end| SeekWindow { start: 0.0, end })
    }
}

#[cfg(feature = "ui-host")]
#[derive(Clone, Debug, Default, PartialEq)]
pub struct MediaInfo {
    pub tracks: Vec<Track>,
    pub chapters: Vec<Chapter>,
    pub width: Option<i64>,
}

#[cfg(feature = "ui-host")]
#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct Chapter {
    #[serde(default)]
    pub title: String,
    pub time: f64,
}

#[cfg(feature = "ui-host")]
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TrackKind {
    Audio,
    Sub,
    #[serde(other)]
    Other,
}

#[cfg(feature = "ui-host")]
#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
pub struct Track {
    pub id: i64,
    #[serde(rename = "type")]
    pub kind: TrackKind,
    #[serde(default)]
    pub lang: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub selected: bool,
    #[serde(default)]
    pub codec: String,
    #[serde(default, rename = "demux-channels")]
    pub channels: Option<serde_json::Value>,
    #[serde(default)]
    pub default: bool,
    #[serde(default)]
    pub forced: bool,
    #[serde(rename = "ff-index")]
    pub stream_index: Option<i64>,
    #[serde(default)]
    pub external: bool,
    #[serde(default, rename = "external-filename")]
    pub external_filename: Option<String>,
    #[serde(skip)]
    pub provider: bool,
}

#[cfg(feature = "ui-host")]
impl Track {
    pub fn channel_layout(&self) -> Option<&str> {
        self.channels.as_ref().and_then(serde_json::Value::as_str)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Decoder {
    #[default]
    D3d11va,
    Software,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct PlaybackSettings {
    pub volume: f64,
    pub muted: bool,
    pub speed: f64,
    pub decoder: Decoder,
    pub exact_seek: bool,
}

impl Default for PlaybackSettings {
    fn default() -> Self {
        Self {
            volume: 20.0,
            muted: false,
            speed: 1.0,
            decoder: Decoder::D3d11va,
            exact_seek: true,
        }
    }
}

impl PlaybackSettings {
    pub fn validate(self) -> Result<Self, &'static str> {
        if !(0.0..=100.0).contains(&self.volume) {
            return Err("Player volume must be between 0 and 100");
        }
        if !(0.25..=4.0).contains(&self.speed) {
            return Err("Playback speed must be between 0.25 and 4");
        }
        Ok(self)
    }
}
