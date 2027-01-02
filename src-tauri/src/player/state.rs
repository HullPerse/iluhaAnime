//! Typed catalog media requests and their sources.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Catalog media request with a stable episode and watch identity.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamOpen {
    pub source_id: String,
    pub source_name: String,
    pub media_id: String,
    pub media_title: String,
    /// The catalog slug, so the history row can reopen the title without a
    /// search. Older callers omit it and the row simply carries no link.
    #[serde(default)]
    pub slug: String,
    pub episode_id: String,
    pub episode_number: i32,
    pub episode_title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cover: Option<String>,
    /// The `AniList` id the catalog matched, when it had one. The player uses it
    /// for episode previews; nothing plays from it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub anilist_id: Option<i64>,
    pub watch_key: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resume: Option<f64>,
    #[serde(default)]
    pub restart: bool,
    /// Request headers the media host needs. A JSON object from the frontend.
    pub headers: BTreeMap<String, String>,
    /// Proxy for mpv's media request; empty means a direct connection.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub proxy_url: Option<String>,
    /// Catalog proxy used when the native player resolves a different voice-over.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub catalog_proxy_url: Option<String>,
    /// Preferred audio language for mpv's `alang`. Sources that serve Sub/Dub
    /// from one master playlist use this to pick the right rendition.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub audio_language: Option<String>,
    /// Bitrate ceiling for mpv's `hls-bitrate`, so a quality row can pin one
    /// rendition of a shared master playlist.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hls_bitrate: Option<u64>,
    /// Whether playback was paused when the request was made, so a quality or
    /// voice-over switch does not start a paused stream.
    #[serde(default)]
    pub paused: bool,
    pub quality: String,
    pub variant_id: String,
    pub sources: Vec<StreamVariantSource>,
    /// Soft subtitle tracks the selected source offers. Players add them with
    /// `sub-add` after the media file loads; embedded tracks never appear here.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub subtitles: Vec<crate::stream::anime_lib_models::SubtitleTrack>,
    /// The episode's voice-over and subtitle rows, handed over by the catalog
    /// window so the player's list is ready without another network request.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub variants: Vec<StreamVariantRow>,
    /// The selected playable media URL.
    pub media_url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub native_queue: Option<NativeStreamQueue>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeStreamQueue {
    pub episodes: Vec<NativeStreamEpisode>,
    pub eof_mode: String,
    pub pause_next: bool,
    pub prefetch: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NativeStreamEpisode {
    pub id: String,
    pub number: i32,
    pub title: Option<String>,
}

/// A catalog row carried inside a stream open request. This mirrors the
/// frontend's `StreamVariant` without pulling the provider's client types into
/// the player state.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamVariantRow {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub language: Option<String>,
    #[serde(default)]
    pub separate_stream: bool,
    pub player: String,
    #[serde(default)]
    pub source_url: String,
}

/// A single playable media source within a stream open request.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamVariantSource {
    pub url: String,
    pub r#type: String,
    pub quality: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hls_bitrate: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub headers: Option<BTreeMap<String, String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub provider_sections: Option<crate::stream::anime_lib_models::ProviderSections>,
}
