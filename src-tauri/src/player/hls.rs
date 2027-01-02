//! Localize host-hopping HLS playlists.
//!
//! `KickAssAnime` spreads the segments of one rendition across a pool of CDN
//! hostnames: every `EXTINF` points at a different `st1.*` host. From this
//! network only one of those hosts serves the files; the rest answer Cloudflare
//! 403, so mpv spends most of its time on failed requests and the cache never
//! catches up. The same paths exist on the working host, so the playlists are
//! fetched once, every segment is moved onto a host that answered, and mpv gets
//! a local master that references local playlists. Every audio rendition is
//! kept, so the player's track menu still lists all languages. Any failure
//! returns the original stream: playback must never depend on this
//! optimisation.

use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::path::PathBuf;
use std::time::Duration;

use reqwest::{Client, Url};
use tauri::{AppHandle, Manager};

use super::state::StreamOpen;

/// Ask for the first bytes of a segment: enough for a status code, small
/// enough that a probe never competes with the episode for bandwidth.
const PROBE_BYTES: &str = "bytes=0-2047";
const FETCH_TIMEOUT: Duration = Duration::from_secs(4);
/// A dead media host must not hold the open longer than the stalling this
/// rewrite removes, so the whole attempt has its own budget.
const LOCALIZE_TIMEOUT: Duration = Duration::from_secs(6);
const VIDEO_PLAYLIST: &str = "video.m3u8";
const LOCAL_MASTER: &str = "master.m3u8";

/// Rewrite a stream onto one working segment host, or return it untouched.
pub async fn localize(app: &AppHandle, stream: &StreamOpen) -> StreamOpen {
    let Some(bitrate) = stream.hls_bitrate else {
        return stream.clone();
    };
    if !stream.media_url.contains(".m3u8") {
        return stream.clone();
    }
    let Ok(dir) = playlists_dir(app) else {
        return stream.clone();
    };
    localize_at(stream, bitrate, dir, true).await
}

pub(crate) async fn localize_native(stream: &StreamOpen, dir: PathBuf) -> StreamOpen {
    let Some(bitrate) = stream.hls_bitrate else {
        return stream.clone();
    };
    if stream.source_id != "kickassanime"
        || stream
            .proxy_url
            .as_deref()
            .is_some_and(|proxy| !proxy.is_empty())
        || !stream.media_url.to_ascii_lowercase().contains(".m3u8")
    {
        return stream.clone();
    }
    localize_at(stream, bitrate, dir, false).await
}

async fn localize_at(stream: &StreamOpen, bitrate: u64, dir: PathBuf, clear: bool) -> StreamOpen {
    match tokio::time::timeout(
        LOCALIZE_TIMEOUT,
        localize_inner(stream, bitrate, dir, clear),
    )
    .await
    {
        Ok(Ok(local)) => local,
        Ok(Err(error)) => {
            tracing::debug!("hls localize skipped: {error}");
            stream.clone()
        }
        Err(_) => {
            tracing::debug!("hls localize timed out");
            stream.clone()
        }
    }
}

async fn localize_inner(
    stream: &StreamOpen,
    bitrate: u64,
    dir: PathBuf,
    clear: bool,
) -> Result<StreamOpen, String> {
    let master_url =
        Url::parse(&stream.media_url).map_err(|error| format!("master URL: {error}"))?;
    let client = Client::builder()
        .timeout(FETCH_TIMEOUT)
        .build()
        .map_err(|error| format!("hls client: {error}"))?;

    let master = fetch_text(&client, &stream.headers, &master_url).await?;
    let parsed = Master::parse(&master, &master_url)?;
    let variant = parsed.variant_for(bitrate)?;
    let requested_audio = parsed.audio_index(stream.audio_language.as_deref())?;
    if !clear
        && (parsed.audio.len() > 32
            || !web_media(&variant.uri)
            || attribute(&variant.attrs, "URI").is_some()
            || parsed.audio.iter().any(|audio| {
                !web_media(&audio.uri)
                    || audio.attrs.matches("URI=").count() != 1
                    || !audio.attrs.contains("URI=\"")
            }))
    {
        return Err("unsupported URL in native HLS master".into());
    }

    let (video, sound) = tokio::join!(
        fetch_text(&client, &stream.headers, &variant.uri),
        fetch_audio(&client, &stream.headers, &parsed.audio)
    );
    let video = video?;
    // The requested voice-over has to survive, otherwise the episode would
    // start in a language the user did not pick. Other renditions may drop.
    if sound[requested_audio].is_err() {
        return Err("the requested audio rendition did not answer".into());
    }
    let available: Vec<(usize, &String)> = sound
        .iter()
        .enumerate()
        .filter_map(|(index, text)| text.as_ref().ok().map(|text| (index, text)))
        .collect();

    let mut hosts = segment_hosts(&video, &variant.uri, &[]);
    for (index, text) in &available {
        hosts = segment_hosts(text, &parsed.audio[*index].uri, &hosts);
    }
    if hosts.len() < 2 {
        return Err("the rendition uses a single segment host".into());
    }
    let working = working_host(&client, &stream.headers, &hosts).await?;
    tracing::debug!(
        host = %working,
        hosts = hosts.len(),
        "hls: segments moved onto one host"
    );

    let video = rewrite_hosts(&video, &variant.uri, &working);
    let sound: Vec<_> = available
        .iter()
        .map(|(index, text)| {
            (
                *index,
                rewrite_hosts(text, &parsed.audio[*index].uri, &working),
            )
        })
        .collect();
    if !clear
        && (!safe_native_media(&video) || sound.iter().any(|(_, text)| !safe_native_media(text)))
    {
        return Err("unsupported reference in native HLS media playlist".into());
    }
    if clear {
        // A legacy replacement owns this directory. Native playback uses a private one.
        let _ = std::fs::remove_dir_all(&dir);
    }
    std::fs::create_dir_all(&dir).map_err(|error| format!("hls directory: {error}"))?;
    std::fs::write(dir.join(VIDEO_PLAYLIST), video)
        .map_err(|error| format!("write video playlist: {error}"))?;

    let mut master_audio: Vec<(String, String)> = Vec::new();
    for (index, text) in sound {
        let file = format!("audio-{index}.m3u8");
        std::fs::write(dir.join(&file), text)
            .map_err(|error| format!("write audio playlist {file}: {error}"))?;
        master_audio.push((parsed.audio[index].attrs.clone(), file));
    }
    std::fs::write(
        dir.join(LOCAL_MASTER),
        build_master(&variant.attrs, &master_audio),
    )
    .map_err(|error| format!("write master playlist: {error}"))?;

    let mut localized = stream.clone();
    localized.media_url = dir.join(LOCAL_MASTER).to_string_lossy().into_owned();
    // The local master carries exactly one video rendition, so there is no
    // bitrate left to pin. The audio language only has to pick between the
    // local renditions.
    localized.hls_bitrate = None;
    Ok(localized)
}

fn web_media(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
        && url.has_host()
        && url.username().is_empty()
        && url.password().is_none()
}

fn safe_native_media(playlist: &str) -> bool {
    playlist.lines().map(str::trim).all(|line| {
        if line.is_empty() {
            return true;
        }
        if line.starts_with('#') {
            let (tag, value) = line.split_once(':').unwrap_or((line, ""));
            return match tag {
                "#EXT-X-KEY" | "#EXT-X-MAP" => {
                    value.matches("URI=").count() == 1
                        && attribute(value, "URI")
                            .and_then(|uri| Url::parse(&uri).ok())
                            .is_some_and(|url| web_media(&url))
                }
                "#EXTM3U"
                | "#EXTINF"
                | "#EXT-X-VERSION"
                | "#EXT-X-TARGETDURATION"
                | "#EXT-X-MEDIA-SEQUENCE"
                | "#EXT-X-DISCONTINUITY-SEQUENCE"
                | "#EXT-X-DISCONTINUITY"
                | "#EXT-X-PLAYLIST-TYPE"
                | "#EXT-X-ENDLIST"
                | "#EXT-X-INDEPENDENT-SEGMENTS"
                | "#EXT-X-BYTERANGE"
                | "#EXT-X-PROGRAM-DATE-TIME"
                | "#EXT-X-GAP" => true,
                _ => false,
            };
        }
        Url::parse(line).is_ok_and(|url| web_media(&url))
    })
}

async fn fetch_text(
    client: &Client,
    headers: &BTreeMap<String, String>,
    url: &Url,
) -> Result<String, String> {
    let mut request = client.get(url.clone());
    for (name, value) in headers {
        request = request.header(name.as_str(), value.as_str());
    }
    let mut response = request.send().await.map_err(|error| error.to_string())?;
    if !response.status().is_success() {
        return Err(format!("{url} answered {}", response.status()));
    }
    const MAX_PLAYLIST_BYTES: usize = 8 * 1024 * 1024;
    let mut text = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
        if chunk.len() > MAX_PLAYLIST_BYTES - text.len() {
            return Err("HLS playlist exceeds the size limit".into());
        }
        text.extend_from_slice(&chunk);
    }
    String::from_utf8(text).map_err(|error| error.to_string())
}

async fn fetch_audio(
    client: &Client,
    headers: &BTreeMap<String, String>,
    renditions: &[AudioRendition],
) -> Vec<Result<String, String>> {
    let mut tasks = tokio::task::JoinSet::new();
    for (index, rendition) in renditions.iter().enumerate() {
        let client = client.clone();
        let headers = headers.clone();
        let url = rendition.uri.clone();
        tasks.spawn(async move { (index, fetch_text(&client, &headers, &url).await) });
    }
    let mut results: Vec<Result<String, String>> =
        vec![Err("audio rendition was not fetched".to_string()); renditions.len()];
    while let Some(joined) = tasks.join_next().await {
        if let Ok((index, result)) = joined {
            results[index] = result;
        }
    }
    results
}

/// Remove the localized playlists of the previous stream.
///
/// Called before a new source writes its own and when the player window goes
/// away, so the cache never grows a pile of masters nothing references.
pub fn clear_playlists(app: &AppHandle) {
    let Ok(dir) = playlists_dir(app) else {
        return;
    };
    match std::fs::remove_dir_all(&dir) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => tracing::debug!("hls localize cleanup skipped: {error}"),
    }
}

fn playlists_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let root = app
        .path()
        .app_cache_dir()
        .map_err(|error| format!("cache directory: {error}"))?;
    Ok(root.join("hls-local"))
}

/// The distinct hosts a playlist draws its segments from. A host already known
/// keeps its earlier sample, so the list stays in playlist order.
fn segment_hosts(playlist: &str, base: &Url, known: &[(String, Url)]) -> Vec<(String, Url)> {
    let mut hosts: Vec<(String, Url)> = known.to_vec();
    for line in playlist.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Ok(url) = base.join(line) else {
            continue;
        };
        let origin = url.origin().ascii_serialization();
        if !hosts.iter().any(|(seen, _)| *seen == origin) {
            hosts.push((origin, url));
        }
    }
    hosts
}

/// The host every segment can be fetched from. A pool where every host answers
/// is left alone: mpv's own rotation then beats a single connection.
async fn working_host(
    client: &Client,
    headers: &BTreeMap<String, String>,
    hosts: &[(String, Url)],
) -> Result<String, String> {
    let mut tasks = tokio::task::JoinSet::new();
    for (index, (origin, sample)) in hosts.iter().enumerate() {
        let client = client.clone();
        let headers = headers.clone();
        let origin = origin.clone();
        let sample = sample.clone();
        tasks.spawn(async move {
            let mut request = client.get(sample).header("Range", PROBE_BYTES);
            for (name, value) in &headers {
                request = request.header(name.as_str(), value.as_str());
            }
            let served = request
                .send()
                .await
                .is_ok_and(|response| response.status().is_success());
            (index, origin, served)
        });
    }
    let mut results: Vec<(usize, String, bool)> = Vec::new();
    while let Some(joined) = tasks.join_next().await {
        if let Ok(result) = joined {
            results.push(result);
        }
    }
    results.sort_by_key(|(index, _, _)| *index);
    let served = results.iter().filter(|(_, _, served)| *served).count();
    if served == 0 {
        return Err("no segment host answered".into());
    }
    if served == results.len() && results.len() > 1 {
        return Err("every segment host answered".into());
    }
    results
        .iter()
        .find(|(_, _, served)| *served)
        .map(|(_, origin, _)| origin.clone())
        .ok_or_else(|| "no segment host answered".into())
}

/// Point every segment in a playlist at `origin`, keeping its path and query.
fn rewrite_hosts(playlist: &str, base: &Url, origin: &str) -> String {
    let Ok(chosen) = Url::parse(origin) else {
        return playlist.to_string();
    };
    let mut out = String::with_capacity(playlist.len() + 64);
    for line in playlist.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            out.push_str(line);
        } else if let Ok(mut url) = base.join(trimmed) {
            let _ = url.set_scheme(chosen.scheme());
            let _ = url.set_host(chosen.host_str());
            let _ = url.set_port(chosen.port());
            out.push_str(url.as_str());
        } else {
            out.push_str(line);
        }
        out.push('\n');
    }
    out
}

/// A master with the chosen video rendition and every fetched audio rendition,
/// all local.
fn build_master(variant_attrs: &str, audio: &[(String, String)]) -> String {
    let group = audio
        .first()
        .and_then(|(attrs, _)| attribute(attrs, "GROUP-ID"))
        .unwrap_or_else(|| "audio".to_string());
    let mut attrs = variant_attrs.trim().trim_end_matches(',').to_string();
    if attribute(&attrs, "AUDIO").is_none() {
        if !attrs.is_empty() {
            attrs.push(',');
        }
        let _ = write!(attrs, "AUDIO=\"{group}\"");
    }
    let mut out = String::from("#EXTM3U\n#EXT-X-INDEPENDENT-SEGMENTS\n");
    for (audio_attrs, file) in audio {
        out.push_str("#EXT-X-MEDIA:");
        out.push_str(&with_uri(audio_attrs, file));
        out.push('\n');
    }
    let _ = write!(out, "#EXT-X-STREAM-INF:{attrs}\n{VIDEO_PLAYLIST}\n");
    out
}

/// Swap the `URI="..."` attribute, keeping every other attribute untouched.
fn with_uri(attrs: &str, uri: &str) -> String {
    let Some(start) = attrs.find("URI=\"") else {
        return attrs.to_string();
    };
    let rest = &attrs[start + 5..];
    let Some(end) = rest.find('"') else {
        return attrs.to_string();
    };
    let mut out = String::with_capacity(attrs.len() + uri.len());
    out.push_str(&attrs[..start]);
    out.push_str("URI=\"");
    out.push_str(uri);
    out.push('"');
    out.push_str(&rest[end + 1..]);
    out
}

struct Master {
    variants: Vec<Rendition>,
    audio: Vec<AudioRendition>,
}

impl Master {
    fn parse(text: &str, base: &Url) -> Result<Self, String> {
        let lines: Vec<&str> = text
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty())
            .collect();
        let mut variants: Vec<Rendition> = Vec::new();
        let mut audio: Vec<AudioRendition> = Vec::new();
        for (index, line) in lines.iter().enumerate() {
            if let Some(attrs) = line.strip_prefix("#EXT-X-STREAM-INF:") {
                let Some(uri) = lines.get(index + 1) else {
                    continue;
                };
                if uri.starts_with('#') {
                    continue;
                }
                if let Ok(uri) = base.join(uri) {
                    variants.push(Rendition {
                        attrs: attrs.to_string(),
                        uri,
                    });
                }
            } else if let Some(attrs) = line.strip_prefix("#EXT-X-MEDIA:") {
                if attribute(attrs, "TYPE").as_deref() != Some("AUDIO") {
                    continue;
                }
                let Some(uri) = attribute(attrs, "URI") else {
                    continue;
                };
                let Ok(uri) = base.join(&uri) else {
                    continue;
                };
                audio.push(AudioRendition {
                    attrs: attrs.to_string(),
                    uri,
                    language: attribute(attrs, "LANGUAGE").unwrap_or_default(),
                    is_default: attribute(attrs, "DEFAULT").as_deref() == Some("YES"),
                });
            }
        }
        if variants.is_empty() {
            return Err("master playlist has no renditions".into());
        }
        Ok(Self { variants, audio })
    }

    /// The rendition the quality row asked for: the exact `BANDWIDTH`, else the
    /// highest one at or below it, else the smallest.
    fn variant_for(&self, bandwidth: u64) -> Result<&Rendition, String> {
        let mut best: Option<(&Rendition, u64)> = None;
        let mut smallest: Option<(&Rendition, u64)> = None;
        for variant in &self.variants {
            let rate = variant.bandwidth();
            if rate == bandwidth {
                return Ok(variant);
            }
            if rate <= bandwidth && best.is_none_or(|(_, known)| rate > known) {
                best = Some((variant, rate));
            }
            if smallest.is_none_or(|(_, known)| rate < known) {
                smallest = Some((variant, rate));
            }
        }
        best.or(smallest)
            .map(|(variant, _)| variant)
            .ok_or_else(|| "no rendition matches the bitrate".into())
    }

    /// Index of the voice-over the player asked for, or of the default one.
    fn audio_index(&self, language: Option<&str>) -> Result<usize, String> {
        if let Some(language) = language.filter(|value| !value.is_empty()) {
            if let Some(index) = self
                .audio
                .iter()
                .position(|rendition| rendition.language.eq_ignore_ascii_case(language))
            {
                return Ok(index);
            }
        }
        self.audio
            .iter()
            .position(|rendition| rendition.is_default)
            .or(if self.audio.is_empty() { None } else { Some(0) })
            .ok_or_else(|| "master playlist has no audio rendition".into())
    }
}

struct Rendition {
    attrs: String,
    uri: Url,
}

impl Rendition {
    fn bandwidth(&self) -> u64 {
        attribute(&self.attrs, "BANDWIDTH")
            .and_then(|value| value.parse().ok())
            .unwrap_or(0)
    }
}

struct AudioRendition {
    attrs: String,
    uri: Url,
    language: String,
    is_default: bool,
}

/// `KEY="value",KEY2=value` into pairs, honouring quoted commas.
fn attributes(attrs: &str) -> Vec<(String, String)> {
    let mut pairs: Vec<(String, String)> = Vec::new();
    let mut current = String::new();
    let mut quoted = false;
    for character in attrs.chars() {
        match character {
            '"' => {
                quoted = !quoted;
                current.push(character);
            }
            ',' if !quoted => {
                push_pair(&mut pairs, &current);
                current.clear();
            }
            _ => current.push(character),
        }
    }
    push_pair(&mut pairs, &current);
    pairs
}

fn push_pair(pairs: &mut Vec<(String, String)>, pair: &str) {
    let Some((key, value)) = pair.split_once('=') else {
        return;
    };
    let key = key.trim();
    if key.is_empty() {
        return;
    }
    pairs.push((key.to_string(), value.trim().trim_matches('"').to_string()));
}

fn attribute(attrs: &str, name: &str) -> Option<String> {
    attributes(attrs)
        .into_iter()
        .find(|(key, _)| key.eq_ignore_ascii_case(name))
        .map(|(_, value)| value)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(text: &str) -> Url {
        Url::parse(text).expect("test URL")
    }

    const MASTER: &str = "#EXTM3U\n\
        #EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"stereo\",NAME=\"English\",LANGUAGE=\"eng\",CHANNELS=\"2\",URI=\"a/en.m3u8\"\n\
        #EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"stereo\",NAME=\"Japanese\",DEFAULT=YES,LANGUAGE=\"jpn\",CHANNELS=\"2\",URI=\"a/jpn.m3u8\"\n\
        #EXT-X-STREAM-INF:BANDWIDTH=5292617,AVERAGE-BANDWIDTH=1354371,RESOLUTION=1280x720,AUDIO=\"stereo\"\n\
        v/720.m3u8\n\
        #EXT-X-STREAM-INF:BANDWIDTH=13678814,AVERAGE-BANDWIDTH=3102690,RESOLUTION=1920x1080,AUDIO=\"stereo\"\n\
        v/1080.m3u8\n";

    fn parsed() -> Master {
        Master::parse(MASTER, &url("https://hls.example/manifest/abc/master.m3u8"))
            .expect("master parses")
    }

    fn audio_entry(language: &str, file: &str) -> (String, String) {
        (
            format!(
                "TYPE=AUDIO,GROUP-ID=\"stereo\",NAME=\"{language}\",LANGUAGE=\"{language}\",CHANNELS=\"2\",URI=\"a/{language}.m3u8\""
            ),
            file.to_string(),
        )
    }

    #[test]
    fn attributes_split_only_outside_quotes() {
        let attrs = "TYPE=AUDIO,NAME=\"English, US\",URI=\"a/b.m3u8\",CHANNELS=\"2\"";
        assert_eq!(attribute(attrs, "NAME").as_deref(), Some("English, US"));
        assert_eq!(attribute(attrs, "URI").as_deref(), Some("a/b.m3u8"));
        assert_eq!(attribute(attrs, "CHANNELS").as_deref(), Some("2"));
        assert!(attribute(attrs, "MISSING").is_none());
    }

    #[test]
    fn the_quality_row_picks_its_exact_rendition() {
        let master = parsed();
        assert!(master
            .variant_for(13_678_814)
            .expect("1080p")
            .uri
            .as_str()
            .ends_with("v/1080.m3u8"));
        assert!(master
            .variant_for(5_292_617)
            .expect("720p")
            .uri
            .as_str()
            .ends_with("v/720.m3u8"));
        // A stale bitrate must still resolve to the best rendition below it.
        assert!(master
            .variant_for(6_000_000)
            .expect("nearest below")
            .uri
            .as_str()
            .ends_with("v/720.m3u8"));
        assert!(master
            .variant_for(1)
            .expect("smallest")
            .uri
            .as_str()
            .ends_with("v/720.m3u8"));
    }

    #[test]
    fn the_audio_track_follows_the_requested_language() {
        let master = parsed();
        assert_eq!(master.audio_index(Some("eng")).expect("eng"), 0);
        assert_eq!(master.audio_index(Some("jpn")).expect("jpn"), 1);
        // An unknown language falls back to the default rendition.
        assert_eq!(master.audio_index(Some("por")).expect("default"), 1);
        assert_eq!(master.audio_index(None).expect("default"), 1);
    }

    #[test]
    fn every_segment_is_moved_onto_the_working_host() {
        let base = url("https://hls.example/manifest/abc/v/720.m3u8");
        let playlist = "#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\n//st1.blocked.xyz/abc/720/000.jpg\n#EXTINF:6.0,\n//st1.works.xyz/abc/720/001.jpg\n#EXT-X-ENDLIST\n";
        let rewritten = rewrite_hosts(playlist, &base, "https://st1.works.xyz");
        assert!(!rewritten.contains("blocked"));
        assert_eq!(
            rewritten.matches("https://st1.works.xyz/abc/720/").count(),
            2
        );
        assert!(rewritten.starts_with("#EXTM3U\n"));
        assert!(rewritten.contains("#EXTINF:6.0,\n"));
    }

    #[test]
    fn a_local_master_keeps_every_audio_rendition_and_the_variant() {
        let master = parsed();
        let variant = master.variant_for(13_678_814).expect("1080p");
        let audio = vec![
            audio_entry("eng", "audio-0.m3u8"),
            audio_entry("jpn", "audio-1.m3u8"),
        ];
        let built = build_master(&variant.attrs, &audio);
        assert!(built.contains("#EXT-X-STREAM-INF:BANDWIDTH=13678814"));
        assert!(built.contains("RESOLUTION=1920x1080"));
        assert_eq!(built.matches("#EXT-X-MEDIA:").count(), 2);
        assert!(built.contains("LANGUAGE=\"eng\""));
        assert!(built.contains("URI=\"audio-0.m3u8\""));
        assert!(built.contains("URI=\"audio-1.m3u8\""));
        assert!(!built.contains("a/jpn.m3u8"));
        assert!(built.ends_with("video.m3u8\n"));
    }

    #[test]
    fn a_variant_without_an_audio_group_gets_one() {
        let built = build_master(
            "BANDWIDTH=1000,RESOLUTION=640x360",
            &[audio_entry("jpn", "audio-1.m3u8")],
        );
        assert!(built.contains("AUDIO=\"stereo\""));
    }

    #[test]
    fn hosts_are_collected_once_across_every_playlist() {
        let video = "#EXTM3U\n//st1.a.xyz/v/000.jpg\n//st1.b.xyz/v/001.jpg\n";
        let sound = "#EXTM3U\n//st1.a.xyz/a/000.jpg\n//st1.c.xyz/a/001.jpg\n";
        let mut hosts = segment_hosts(video, &url("https://hls.example/v/720.m3u8"), &[]);
        hosts = segment_hosts(sound, &url("https://hls.example/a/jpn.m3u8"), &hosts);
        let names: Vec<&str> = hosts.iter().map(|(origin, _)| origin.as_str()).collect();
        assert_eq!(
            names,
            vec![
                "https://st1.a.xyz",
                "https://st1.b.xyz",
                "https://st1.c.xyz"
            ]
        );
    }
}
