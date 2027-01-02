//! `KickAssAnime` (kaa.al) integration.
//!
//! The catalog, the language list, the episode pages and the player rows are all
//! plain JSON under `/api/show`. The player itself is an Astro page that
//! serialises its props inline: `manifest` holds the master HLS URL and
//! `subtitles` the `WebVTT` tracks, so resolving an episode costs one HTML read
//! plus one playlist read.
//!
//! Two details decide whether the stream reaches mpv:
//!
//! * The master playlist keeps video and audio apart (`EXT-X-MEDIA`), and the
//!   segment URLs are disguised as `.jpg`. The HLS demuxer refuses those
//!   segments unless `extension_picky` is off, so the player writes that
//!   demuxer option for stream playback (see
//!   the native player's bounded stream cache).
//! * The media hosts answer 403 without a `Referer`, so every variant carries
//!   the site origin as its header set.

use std::collections::{BTreeMap, HashMap};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use regex_lite::Regex;
use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::scrapers::clients::resolve_proxy;
use crate::stream::anime_lib_client::USER_AGENT;
use crate::stream::anime_lib_models::{
    AnimeLibAnime, AnimeLibEpisode, AnimeLibSearchFilters, AnimeLibSearchPage, AnimeLibVariant,
    AudioTrack, StreamResolutionError, StreamVariant, SubtitleTrack,
};
use crate::stream::anime_lib_resolver::keep_playable;
use crate::stream::commands::{
    AnimeLibEpisodesInput, AnimeLibPlayersInput, AnimeLibSourcesInput, AnimeLibTitle,
    AnimeLibTitleInput, SearchAnimeLibInput,
};

const SITE: &str = "https://kaa.al";
const API: &str = "https://kaa.al/api";
const SOURCE_PREFIX: &str = "kickassanime:";
/// The site exposes one episode list per audio language. Japanese audio is the
/// subtitled row; English is the dub.
const SUB_LANG: &str = "ja-JP";
const DUB_LANG: &str = "en-US";
const CACHE_TTL: Duration = Duration::from_mins(5);
const CACHE_LIMIT: usize = 64;

/// An image handle. The API returns a base name and the site resolves it under
/// `/image/<kind>/<name>.<ext>`.
#[derive(Debug, Clone, Default, Deserialize)]
struct Image {
    #[serde(default)]
    formats: Vec<String>,
    #[serde(default)]
    hq: String,
}

/// One row of the search, trending and details answers. The details answer is a
/// superset of the list row, so one shape reads both.
#[derive(Debug, Clone, Default, Deserialize)]
struct ShowRow {
    #[serde(default)]
    slug: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    title_en: Option<String>,
    #[serde(default)]
    synopsis: Option<String>,
    #[serde(default)]
    genres: Vec<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    year: Option<i32>,
    #[serde(default)]
    episode_count: Option<i32>,
    #[serde(rename = "type", default)]
    media_type: Option<String>,
    /// The site's age label (`PG-13`, `R-17`, ...), not a score.
    #[serde(default)]
    rating: Option<String>,
    #[serde(default)]
    poster: Option<Image>,
    #[serde(default)]
    banner: Option<Image>,
}

#[derive(Debug, Default, Deserialize)]
struct SearchResponse {
    #[serde(default)]
    result: Vec<ShowRow>,
    #[serde(default, rename = "maxPage")]
    max_page: Option<i64>,
    /// The trending endpoint pages under a different key.
    #[serde(default, rename = "page_count")]
    page_count: Option<i64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct RawEpisode {
    #[serde(default)]
    slug: String,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    episode_number: Option<f64>,
    #[serde(default)]
    episode_string: Option<String>,
    #[serde(default)]
    duration_ms: Option<i64>,
}

#[derive(Debug, Default, Deserialize)]
struct EpisodesResponse {
    #[serde(default)]
    result: Vec<RawEpisode>,
    /// One entry per page the site reports; the length is the page count.
    #[serde(default)]
    pages: Vec<Value>,
}

#[derive(Debug, Default, Deserialize)]
struct LanguageResponse {
    #[serde(default)]
    result: Vec<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct PlayerServer {
    #[serde(default)]
    name: String,
    #[serde(default)]
    src: String,
}

#[derive(Debug, Default, Deserialize)]
struct EpisodeResponse {
    #[serde(default)]
    servers: Vec<PlayerServer>,
}

struct CachedEpisodes {
    at: Instant,
    rows: Vec<RawEpisode>,
}

static EPISODE_CACHE: OnceLock<Mutex<HashMap<String, CachedEpisodes>>> = OnceLock::new();

fn episode_cache() -> &'static Mutex<HashMap<String, CachedEpisodes>> {
    EPISODE_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn cache_get(key: &str) -> Option<Vec<RawEpisode>> {
    let mut cache = crate::sync_utils::lock_or_recover(episode_cache(), "kickassanime cache");
    let entry = cache.get(key)?;
    if entry.at.elapsed() > CACHE_TTL {
        cache.remove(key);
        drop(cache);
        return None;
    }
    Some(entry.rows.clone())
}

fn cache_put(key: String, rows: Vec<RawEpisode>) {
    let mut cache = crate::sync_utils::lock_or_recover(episode_cache(), "kickassanime cache");
    if cache.len() >= CACHE_LIMIT {
        cache.retain(|_, entry| entry.at.elapsed() <= CACHE_TTL);
        if cache.len() >= CACHE_LIMIT {
            cache.clear();
        }
    }
    cache.insert(
        key,
        CachedEpisodes {
            at: Instant::now(),
            rows,
        },
    );
}

fn network_error(error: reqwest::Error) -> StreamResolutionError {
    StreamResolutionError::NetworkError {
        message: format!("KickAssAnime request failed: {error}"),
    }
}

/// The media id stored in catalog rows and history entries.
fn source_media_id(raw: &str) -> String {
    format!("{SOURCE_PREFIX}{raw}")
}

fn raw_media_id(id: &str) -> &str {
    let trimmed = id.trim();
    trimmed.strip_prefix(SOURCE_PREFIX).unwrap_or(trimmed)
}

/// The API answers raw enum values (`finished_airing`); the catalog renders the
/// status verbatim, so it is mapped to the same Russian labels `AnimeLib` ships.
fn status_label(status: Option<String>) -> Option<String> {
    let raw = status?;
    let normalized = raw.trim().to_ascii_lowercase().replace([' ', '-'], "_");
    let label = match normalized.as_str() {
        "finished_airing" | "finished" => "Завершён",
        "current_airing" | "airing" | "releasing" => "Онгоинг",
        "not_yet_aired" | "upcoming" | "not_yet_released" => "Анонс",
        _ => return Some(raw),
    };
    Some(label.to_string())
}

fn image_url(kind: &str, image: &Image) -> Option<String> {
    let name = image.hq.trim();

    if name.is_empty() {
        return None;
    }
    let extension = if image.formats.iter().any(|format| format == "webp") {
        "webp"
    } else {
        "jpg"
    };
    Some(format!("{SITE}/image/{kind}/{name}.{extension}"))
}

fn into_anime(row: ShowRow) -> AnimeLibAnime {
    let english = row
        .title_en
        .clone()
        .filter(|title| !title.trim().is_empty());
    let title = english.clone().unwrap_or_else(|| row.title.clone());
    let synonyms = if english.is_some() && !row.title.trim().is_empty() {
        vec![row.title.clone()]
    } else {
        Vec::new()
    };

    AnimeLibAnime {
        id: source_media_id(&row.slug),
        title,
        synonyms,
        cover: row
            .poster
            .as_ref()
            .and_then(|image| image_url("poster", image)),
        banner: row
            .banner
            .as_ref()
            .and_then(|image| image_url("banner", image)),
        description: row.synopsis,
        year: row.year,
        status: status_label(row.status),
        genres: row.genres,
        episode_count: row.episode_count,
        rating: None,
        rating_votes: None,
        media_type: row.media_type,
        age_rating: row.rating,
        views: None,
        anilist_id: None,
        sub_or_dub: None,
        slug_url: row.slug,
    }
}

fn parse_episode_id(episode_id: &str) -> Result<(String, String), StreamResolutionError> {
    let raw = raw_media_id(episode_id);
    let (show, episode) =
        raw.split_once('|')
            .ok_or_else(|| StreamResolutionError::UnsupportedFormat {
                message: format!("KickAssAnime episode id is missing its show: {episode_id}"),
            })?;
    let show = show.trim();
    let episode = episode.trim();

    if show.is_empty() || episode.is_empty() {
        return Err(StreamResolutionError::UnsupportedFormat {
            message: format!("KickAssAnime episode id is incomplete: {episode_id}"),
        });
    }
    Ok((show.to_string(), episode.to_string()))
}

/// A variant row id is `<language>:<episode slug>`. The player concatenates its
/// own name, so the resolved id is `<player>:<language>:<episode slug>`; the
/// site keys the playable server list by that episode slug.
fn parse_variant_id(variant_id: &str) -> Result<(String, String), StreamResolutionError> {
    let trimmed = variant_id.trim();
    let rest = trimmed.strip_prefix("KickAssAnime:").unwrap_or(trimmed);
    let mut parts = rest.split(':');
    let language = parts.next().unwrap_or("").trim();
    let slug = parts.next().unwrap_or("").trim();

    if language.is_empty() || slug.is_empty() {
        return Err(StreamResolutionError::UnsupportedFormat {
            message: format!("KickAssAnime player id is incomplete: {variant_id}"),
        });
    }
    Ok((language.to_string(), slug.to_string()))
}

fn quality_label(height: u32) -> String {
    format!("{height}p")
}

fn numeric_quality(quality: &str) -> u32 {
    quality.trim_end_matches('p').parse().unwrap_or(0)
}

/// Read the stream rows from the player page. The props are HTML-escaped, and
/// the site serialises them as `"manifest":[0,"<url>"]` with one entry per
/// subtitle.
fn parse_player(html: &str) -> (Option<String>, Vec<(String, String, String)>) {
    let unescaped = html.replace("&quot;", "\"").replace("\\/", "/");

    let manifest = Regex::new(r#""manifest":\[0,"([^"]+)""#)
        .ok()
        .and_then(|regex| regex.captures(&unescaped))
        .map(|captures| captures[1].to_string());

    let subtitles =
        Regex::new(r#""language":\[0,"([^"]+)"\],"name":\[0,"([^"]+)"\],"src":\[0,"([^"]+)""#)
            .ok()
            .map_or_default(|regex| {
                regex
                    .captures_iter(&unescaped)
                    .map(|captures| {
                        (
                            captures[1].to_string(),
                            captures[2].to_string(),
                            captures[3].to_string(),
                        )
                    })
                    .collect()
            });

    (manifest, subtitles)
}

#[derive(Debug, Clone, PartialEq)]
struct MasterRendition {
    quality: String,
    url: String,
    bandwidth: u64,
}

/// Parse a master playlist into rendition rows, tallest first.
///
/// A variant playlist carries video only: the audio renditions stay declared in
/// the master. Playback keeps the master URL and selects one rendition through
/// mpv's `hls-bitrate`, so every quality row can share the same URL without
/// muting the episode.
fn parse_master(text: &str, master_url: &str) -> Vec<MasterRendition> {
    let resolution = Regex::new(r"RESOLUTION=\d+x(\d+)").expect("static resolution pattern");
    // The peak `BANDWIDTH` is what mpv's `hls-bitrate` compares against, but a
    // master may list `AVERAGE-BANDWIDTH` first; anchor past the colon or comma.
    let bandwidth = Regex::new(r"(?:^|[:,])BANDWIDTH=(\d+)").expect("static bandwidth pattern");
    let base = master_url
        .rsplit_once('/')
        .map_or_else(|| master_url.to_string(), |(head, _)| head.to_string());
    let mut rows: Vec<MasterRendition> = Vec::new();
    let mut pending: Option<(u32, u64)> = None;

    for raw_line in text.lines() {
        let line = raw_line.trim();

        if line.is_empty() {
            continue;
        }
        if line.starts_with("#EXT-X-STREAM-INF") {
            let height = resolution
                .captures(line)
                .and_then(|captures| captures[1].parse::<u32>().ok());
            let bits = bandwidth
                .captures(line)
                .and_then(|captures| captures[1].parse::<u64>().ok())
                .unwrap_or(0);
            pending = height.map(|height| (height, bits));
            continue;
        }
        if line.starts_with('#') {
            continue;
        }
        let Some((height, bits)) = pending.take() else {
            continue;
        };
        let url = if line.starts_with("http://") || line.starts_with("https://") {
            line.to_string()
        } else if let Some(rest) = line.strip_prefix("//") {
            format!("https://{rest}")
        } else {
            format!("{base}/{line}")
        };
        let quality = quality_label(height);

        if rows.iter().any(|row| row.quality == quality) {
            continue;
        }
        rows.push(MasterRendition {
            quality,
            url,
            bandwidth: bits,
        });
    }

    rows.sort_by_key(|row| std::cmp::Reverse(numeric_quality(&row.quality)));
    rows
}

#[derive(Debug, Clone)]
struct AudioRendition {
    name: String,
    language: String,
    default: bool,
}

/// Read the `EXT-X-MEDIA` audio renditions from a master playlist. A flag or
/// surround group can repeat a language; the first row per language wins.
fn parse_audio_renditions(text: &str) -> Vec<AudioRendition> {
    let name = Regex::new(r#"NAME="([^"]*)""#).expect("static audio name pattern");
    let language = Regex::new(r#"LANGUAGE="([^"]*)""#).expect("static audio language pattern");
    let mut rows: Vec<AudioRendition> = Vec::new();

    for raw_line in text.lines() {
        let line = raw_line.trim();

        if !line.starts_with("#EXT-X-MEDIA") || !line.contains("TYPE=AUDIO") {
            continue;
        }
        let Some(language) = language
            .captures(line)
            .map(|captures| captures[1].to_string())
        else {
            continue;
        };
        if rows
            .iter()
            .any(|row| row.language.eq_ignore_ascii_case(&language))
        {
            continue;
        }
        let name = name
            .captures(line)
            .map_or_default(|captures| captures[1].to_string());
        rows.push(AudioRendition {
            name,
            language,
            default: line.contains("DEFAULT=YES"),
        });
    }
    rows
}

/// Whether an episode language (`ja-JP`) names an HLS track language (`jpn`).
fn same_language(left: &str, right: &str) -> bool {
    fn primary(value: &str) -> String {
        value
            .trim()
            .to_ascii_lowercase()
            .split(['-', '_'])
            .next()
            .unwrap_or("")
            .to_string()
    }

    let left = primary(left);
    let right = primary(right);

    left == right
        || matches!(
            (left.as_str(), right.as_str()),
            ("ja", "jpn") | ("jpn", "ja") | ("en", "eng") | ("eng", "en")
        )
}

/// Build the audio tracks the chosen language variant should prefer. The
/// Sub/Dub rows share one master, so the language is the only thing that
/// tells mpv which rendition to select.
fn audio_tracks(server: &str, renditions: &[AudioRendition], language: &str) -> Vec<AudioTrack> {
    let preferred = renditions
        .iter()
        .position(|row| same_language(language, &row.language))
        .or_else(|| renditions.iter().position(|row| row.default));

    renditions
        .iter()
        .enumerate()
        .map(|(index, row)| AudioTrack {
            id: format!("{server}:audio:{index}"),
            language: row.language.clone(),
            title: Some(row.name.clone()).filter(|name| !name.trim().is_empty()),
            default: Some(index) == preferred,
        })
        .collect()
}

fn media_headers() -> BTreeMap<String, String> {
    let mut headers = BTreeMap::new();
    headers.insert("Referer".to_string(), format!("{SITE}/"));
    headers.insert("User-Agent".to_string(), USER_AGENT.to_string());
    headers
}

/// HTTP client for the `KickAssAnime` source.
pub struct KickAssAnimeClient {
    client: reqwest::Client,
    proxy: Option<String>,
}

impl KickAssAnimeClient {
    pub fn with_proxy(proxy: Option<String>) -> Result<Self, String> {
        let proxy = proxy.filter(|value| !value.trim().is_empty());
        let mut builder = reqwest::Client::builder()
            .user_agent(USER_AGENT)
            .timeout(Duration::from_secs(20))
            .redirect(reqwest::redirect::Policy::limited(5));

        if let Some(proxy) = proxy.as_deref() {
            builder = builder.proxy(reqwest::Proxy::all(proxy).map_err(|error| error.to_string())?);
        }
        Ok(Self {
            client: builder.build().map_err(|error| error.to_string())?,
            proxy,
        })
    }

    fn api_headers() -> reqwest::header::HeaderMap {
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert(
            reqwest::header::ACCEPT,
            reqwest::header::HeaderValue::from_static("application/json, text/plain, */*"),
        );
        headers.insert(
            reqwest::header::ORIGIN,
            reqwest::header::HeaderValue::from_static(SITE),
        );
        headers.insert(
            reqwest::header::REFERER,
            reqwest::header::HeaderValue::from_static(SITE),
        );
        headers
    }

    async fn read_json<T: DeserializeOwned>(
        &self,
        request: reqwest::RequestBuilder,
    ) -> Result<T, StreamResolutionError> {
        let response = request.send().await.map_err(network_error)?;
        let status = response.status();
        let body = response.text().await.map_err(network_error)?;

        if !status.is_success() {
            return Err(StreamResolutionError::NetworkError {
                message: format!("KickAssAnime answered HTTP {status}"),
            });
        }
        serde_json::from_str(&body).map_err(|error| StreamResolutionError::NetworkError {
            message: format!("KickAssAnime JSON shape changed: {error}"),
        })
    }

    async fn read_text(&self, url: &str) -> Result<String, StreamResolutionError> {
        let response = self
            .client
            .get(url)
            .header(reqwest::header::REFERER, format!("{SITE}/"))
            .header(reqwest::header::ORIGIN, SITE)
            .send()
            .await
            .map_err(network_error)?;
        let status = response.status();

        if !status.is_success() {
            return Err(StreamResolutionError::NetworkError {
                message: format!("KickAssAnime answered HTTP {status} for {url}"),
            });
        }
        response.text().await.map_err(network_error)
    }

    fn cache_key(&self, show: &str, language: &str) -> String {
        format!("{}|{show}|{language}", self.proxy.as_deref().unwrap_or(""))
    }

    async fn languages(&self, show: &str) -> Result<Vec<String>, StreamResolutionError> {
        let response: LanguageResponse = self
            .read_json(
                self.client
                    .get(format!("{API}/show/{show}/language"))
                    .headers(Self::api_headers()),
            )
            .await?;
        Ok(response.result)
    }

    /// Every episode row the site publishes for one audio language, across the
    /// page count it reports. Cached: `players` and `stream_sources` both ask
    /// for it, and a quality switch repeats the resolve.
    async fn episodes_for(
        &self,
        show: &str,
        language: &str,
    ) -> Result<Vec<RawEpisode>, StreamResolutionError> {
        let key = self.cache_key(show, language);

        if let Some(rows) = cache_get(&key) {
            return Ok(rows);
        }

        let first: EpisodesResponse = self
            .read_json(
                self.client
                    .get(format!("{API}/show/{show}/episodes?page=1&lang={language}"))
                    .headers(Self::api_headers()),
            )
            .await?;
        let page_count = first.pages.len().max(1);
        let mut rows = first.result;

        for page in 2..=page_count {
            let response: EpisodesResponse = self
                .read_json(
                    self.client
                        .get(format!(
                            "{API}/show/{show}/episodes?page={page}&lang={language}"
                        ))
                        .headers(Self::api_headers()),
                )
                .await?;
            rows.extend(response.result);
        }
        rows.retain(|row| !row.slug.trim().is_empty());
        cache_put(key, rows.clone());
        Ok(rows)
    }

    async fn resolve_episodes(
        &self,
        show: &str,
        language: &str,
    ) -> Result<Vec<AnimeLibEpisode>, StreamResolutionError> {
        let rows = self.episodes_for(show, language).await?;
        let mut episodes: Vec<AnimeLibEpisode> = rows
            .into_iter()
            .map(|row| {
                let number = row
                    .episode_number
                    .or_else(|| {
                        row.episode_string
                            .as_deref()
                            .and_then(|text| text.parse::<f64>().ok())
                    })
                    .unwrap_or(0.0);
                let string = row
                    .episode_string
                    .clone()
                    .unwrap_or_else(|| format!("{number}"));
                AnimeLibEpisode {
                    id: format!("{SOURCE_PREFIX}{show}|{string}"),
                    number: number.round() as i32,
                    title: row.title.filter(|title| !title.trim().is_empty()),
                    air_date: None,
                    duration: row.duration_ms.map(|millis| (millis / 1000) as i32),
                    cover: None,
                }
            })
            .collect();
        episodes.sort_by_key(|episode| episode.number);
        episodes.dedup_by_key(|episode| episode.id.clone());
        Ok(episodes)
    }

    /// The catalog. An empty query browses the trending list, which is the only
    /// listing the API serves without a search term.
    pub async fn search(
        &self,
        query: &str,
        page: Option<i32>,
        _filters: &AnimeLibSearchFilters,
    ) -> Result<AnimeLibSearchPage, StreamResolutionError> {
        let page = page.unwrap_or(1).max(1);
        let trimmed = query.trim();
        let response: SearchResponse = if trimmed.is_empty() {
            self.read_json(
                self.client
                    .get(format!("{API}/show/trending?page={page}"))
                    .headers(Self::api_headers()),
            )
            .await?
        } else {
            self.read_json(
                self.client
                    .post(format!("{API}/fsearch"))
                    .headers(Self::api_headers())
                    .json(&json!({ "page": page, "query": trimmed })),
            )
            .await?
        };
        let items: Vec<AnimeLibAnime> = response
            .result
            .into_iter()
            .filter(|row| !row.slug.trim().is_empty())
            .map(into_anime)
            .collect();
        let last_page = response
            .max_page
            .or(response.page_count)
            .map(|value| value as i32);

        Ok(AnimeLibSearchPage {
            items,
            page,
            last_page,
            total: None,
        })
    }

    fn preferred_language(languages: &[String]) -> String {
        languages
            .iter()
            .find(|language| language.as_str() == SUB_LANG)
            .or_else(|| languages.first())
            .cloned()
            .unwrap_or_else(|| SUB_LANG.to_string())
    }

    /// The title and its episode list. Episodes come from the subtitled row.
    pub async fn show(&self, slug: &str) -> Result<AnimeLibTitle, StreamResolutionError> {
        let raw = raw_media_id(slug).to_string();
        let details: ShowRow = self
            .read_json(
                self.client
                    .get(format!("{API}/show/{raw}"))
                    .headers(Self::api_headers()),
            )
            .await?;
        let languages = self.languages(&raw).await.unwrap_or_default();
        let language = Self::preferred_language(&languages);
        let episodes = self.resolve_episodes(&raw, &language).await?;

        Ok(AnimeLibTitle {
            anime: into_anime(details),
            episodes,
        })
    }

    pub async fn episodes(
        &self,
        anime_id: &str,
    ) -> Result<Vec<AnimeLibEpisode>, StreamResolutionError> {
        let raw = raw_media_id(anime_id).to_string();
        let languages = self.languages(&raw).await.unwrap_or_default();
        let language = Self::preferred_language(&languages);
        self.resolve_episodes(&raw, &language).await
    }

    /// One row per audio language that carries this episode. The row id keeps
    /// the episode slug of that language, because the playable servers are keyed
    /// by it.
    pub async fn players(
        &self,
        episode_id: &str,
    ) -> Result<Vec<AnimeLibVariant>, StreamResolutionError> {
        let (show, episode) = parse_episode_id(episode_id)?;
        let target = episode.parse::<f64>().unwrap_or(0.0);
        let languages = self.languages(&show).await?;
        let mut rows: Vec<AnimeLibVariant> = Vec::new();

        for (language, label) in [(SUB_LANG, "Sub"), (DUB_LANG, "Dub")] {
            if !languages.iter().any(|known| known == language) {
                continue;
            }
            let Ok(list) = self.episodes_for(&show, language).await else {
                continue;
            };
            let Some(found) = list.iter().find(|row| {
                row.episode_string.as_deref() == Some(episode.as_str())
                    || row
                        .episode_number
                        .is_some_and(|number| (number - target).abs() < 0.01)
            }) else {
                continue;
            };
            // The player builds `<variant.player>:<variant.id>`, so the id must
            // stay unprefixed or the resolved variant id would repeat the name
            // and every episode request would 404.
            rows.push(AnimeLibVariant {
                id: format!("{language}:{}", found.slug),
                name: format!("{label} · KickAssAnime"),
                language: Some(label.to_string()),
                separate_stream: true,
                player: "KickAssAnime".to_string(),
                source_url: format!("{SITE}/{show}/ep-{episode}-{}", found.slug),
            });
        }

        if rows.is_empty() {
            return Err(StreamResolutionError::NoVariants {
                message: "This episode has no KickAssAnime players".to_string(),
            });
        }
        Ok(rows)
    }

    /// Resolve one player row into every quality its master playlist offers.
    pub async fn stream_sources(
        &self,
        episode_id: &str,
        variant_id: &str,
    ) -> Result<Vec<StreamVariant>, StreamResolutionError> {
        let (show, episode) = parse_episode_id(episode_id)?;
        let (language, slug) = parse_variant_id(variant_id)?;
        let details: EpisodeResponse = self
            .read_json(
                self.client
                    .get(format!("{API}/show/{show}/episode/ep-{episode}-{slug}"))
                    .headers(Self::api_headers()),
            )
            .await?;
        let mut variants: Vec<StreamVariant> = Vec::new();
        let mut last_error: Option<StreamResolutionError> = None;

        for server in details.servers {
            let src = server.src.trim();

            if src.is_empty() {
                continue;
            }
            let server_name = if server.name.trim().is_empty() {
                "KickAssAnime"
            } else {
                server.name.trim()
            };
            let (manifest, tracks) = match self.read_text(src).await {
                Ok(html) => parse_player(&html),
                Err(error) => {
                    last_error = Some(error);
                    continue;
                }
            };
            let Some(manifest) = manifest else {
                last_error = Some(StreamResolutionError::UnsupportedFormat {
                    message: format!("KickAssAnime player {server_name} has no manifest"),
                });
                continue;
            };
            let master = match self.read_text(&manifest).await {
                Ok(text) => text,
                Err(error) => {
                    last_error = Some(error);
                    continue;
                }
            };
            let subtitles: Vec<SubtitleTrack> = tracks
                .iter()
                .enumerate()
                .map(|(index, (language, name, url))| SubtitleTrack {
                    id: format!("{server_name}:{language}:{index}"),
                    url: url.clone(),
                    language: if name.trim().is_empty() {
                        language.clone()
                    } else {
                        name.clone()
                    },
                    is_default: language.eq_ignore_ascii_case("en"),
                    headers: media_headers(),
                })
                .collect();

            // Every quality row points at the master: a variant playlist has
            // no audio. `hls-bitrate` narrows the master down to that rendition
            // while keeping the audio group attached.
            let renditions = parse_master(&master, &manifest);

            if renditions.is_empty() {
                last_error = Some(StreamResolutionError::UnsupportedFormat {
                    message: format!("KickAssAnime player {server_name} has an empty playlist"),
                });
                continue;
            }
            let audio = audio_tracks(server_name, &parse_audio_renditions(&master), &language);

            for rendition in renditions {
                variants.push(StreamVariant {
                    variant_id: variant_id.to_string(),
                    quality: rendition.quality.clone(),
                    // The player's quality menu renders `label`; every other
                    // source prints the bare rendition there, so the server
                    // name stays in the row's error/status text instead of the
                    // menu.
                    label: rendition.quality.clone(),
                    r#type: "m3u8".to_string(),
                    url: manifest.clone(),
                    headers: media_headers(),
                    subtitles: subtitles.clone(),
                    audio_tracks: audio.clone(),
                    hls_bitrate: Some(rendition.bandwidth).filter(|bits| *bits > 0),
                    provider_sections: None,
                });
            }
            // Servers are mirrors of the same episode. The first playable one
            // is enough, and stopping here keeps the resolve to one player
            // page instead of one request per mirror.
            break;
        }

        if variants.is_empty() {
            return Err(
                last_error.unwrap_or_else(|| StreamResolutionError::NoVariants {
                    message: "KickAssAnime answered without playable links".to_string(),
                }),
            );
        }
        variants.sort_by_key(|variant| std::cmp::Reverse(numeric_quality(&variant.quality)));
        Ok(keep_playable(variants))
    }

    /// Drop the cached episode list for this row so a retry re-reads the site.
    pub fn invalidate_episode_sources(
        &self,
        episode_id: &str,
        variant_id: &str,
    ) -> Result<(), StreamResolutionError> {
        let (show, _) = parse_episode_id(episode_id)?;
        let (language, _) = parse_variant_id(variant_id)?;
        crate::sync_utils::lock_or_recover(episode_cache(), "kickassanime cache")
            .remove(&self.cache_key(&show, &language));
        Ok(())
    }
}

fn client_for(
    proxy_url: Option<String>,
    proxy_url_camel: Option<String>,
) -> Result<KickAssAnimeClient, String> {
    KickAssAnimeClient::with_proxy(resolve_proxy(proxy_url, proxy_url_camel))
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn kickassanime_test_connection(
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<String, String> {
    let page = client_for(proxy_url, proxyUrl)?
        .search("", Some(1), &AnimeLibSearchFilters::default())
        .await
        .map_err(|error| error.to_string())?;
    Ok(format!("{} titles", page.items.len()))
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn kickassanime_search(
    input: SearchAnimeLibInput,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<AnimeLibSearchPage, String> {
    client_for(proxy_url, proxyUrl)?
        .search(&input.query, input.page, &input.filters)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn kickassanime_title(
    input: AnimeLibTitleInput,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<AnimeLibTitle, String> {
    client_for(proxy_url, proxyUrl)?
        .show(&input.slug)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn kickassanime_episodes(
    input: AnimeLibEpisodesInput,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<AnimeLibEpisode>, String> {
    client_for(proxy_url, proxyUrl)?
        .episodes(&input.anime_id)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn kickassanime_players(
    input: AnimeLibPlayersInput,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<AnimeLibVariant>, String> {
    client_for(proxy_url, proxyUrl)?
        .players(&input.episode_id)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn kickassanime_stream_sources(
    input: AnimeLibSourcesInput,
    proxy_url: Option<String>,
    proxyUrl: Option<String>,
) -> Result<Vec<StreamVariant>, String> {
    let client = client_for(proxy_url, proxyUrl)?;

    if input.refresh {
        let _ = client.invalidate_episode_sources(&input.episode_id, &input.variant_id);
    }
    client
        .stream_sources(&input.episode_id, &input.variant_id)
        .await
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn media_ids_round_trip() {
        let id = source_media_id("sousou-no-frieren-2d15");

        assert_eq!(id, "kickassanime:sousou-no-frieren-2d15");
        assert_eq!(raw_media_id(&id), "sousou-no-frieren-2d15");
        assert_eq!(raw_media_id("plain"), "plain");
    }

    #[test]
    fn episode_ids_split_into_show_and_episode() {
        let (show, episode) =
            parse_episode_id("kickassanime:sousou-no-frieren-2d15|12.5").expect("valid id");

        assert_eq!(show, "sousou-no-frieren-2d15");
        assert_eq!(episode, "12.5");
        assert!(parse_episode_id("kickassanime:only-show").is_err());
        assert!(parse_episode_id("kickassanime:|1").is_err());
    }

    #[test]
    fn variant_ids_carry_language_and_slug() {
        let (language, slug) =
            parse_variant_id("KickAssAnime:ja-JP:aa83b7:1080p").expect("valid id");

        assert_eq!(language, "ja-JP");
        assert_eq!(slug, "aa83b7");
        assert!(parse_variant_id("KickAssAnime:ja-JP").is_err());
    }

    #[test]
    fn player_props_yield_manifest_and_subtitles() {
        let html = r#"<astro-island props="{&quot;manifest&quot;:[0,&quot;https://hls.example/manifest/a/master.m3u8&quot;],&quot;subtitles&quot;:[1,[[0,{&quot;language&quot;:[0,&quot;en&quot;],&quot;name&quot;:[0,&quot;English&quot;],&quot;src&quot;:[0,&quot;https://subs.example/en.vtt&quot;]}]]}"></astro-island>"#;
        let (manifest, tracks) = parse_player(html);

        assert_eq!(
            manifest.as_deref(),
            Some("https://hls.example/manifest/a/master.m3u8")
        );
        assert_eq!(tracks.len(), 1);
        assert_eq!(tracks[0].0, "en");
        assert_eq!(tracks[0].1, "English");
        assert_eq!(tracks[0].2, "https://subs.example/en.vtt");
    }

    #[test]
    fn master_playlist_becomes_sorted_qualities() {
        let master = "#EXTM3U\n\
            #EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=1280x720\n\
            low/playlist.m3u8\n\
            #EXT-X-STREAM-INF:BANDWIDTH=2,RESOLUTION=1920x1080\n\
            high/playlist.m3u8\n\
            #EXT-X-STREAM-INF:BANDWIDTH=3,RESOLUTION=640x360\n\
            //cdn.example/tiny/playlist.m3u8\n";
        let rows = parse_master(master, "https://hls.example/manifest/a/master.m3u8");

        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0].quality, "1080p");
        assert_eq!(
            rows[0].url,
            "https://hls.example/manifest/a/high/playlist.m3u8"
        );
        assert_eq!(rows[0].bandwidth, 2);
        assert_eq!(rows[2].quality, "360p");
        assert_eq!(rows[2].url, "https://cdn.example/tiny/playlist.m3u8");
    }

    #[test]
    fn peak_bandwidth_wins_over_average_bandwidth() {
        let master = "#EXTM3U\n\
            #EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=1000,BANDWIDTH=2000,RESOLUTION=1280x720\n\
            playlist.m3u8\n";
        let rows = parse_master(master, "https://hls.example/manifest/a/master.m3u8");

        assert_eq!(rows[0].bandwidth, 2000);
    }

    #[test]
    fn audio_renditions_follow_the_selected_language() {
        let master = "#EXTM3U\n\
            #EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"stereo\",NAME=\"Japanese\",DEFAULT=YES,LANGUAGE=\"jpn\"\n\
            #EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"stereo\",NAME=\"English\",LANGUAGE=\"eng\"\n";
        let renditions = parse_audio_renditions(master);

        assert_eq!(renditions.len(), 2);
        assert_eq!(renditions[0].language, "jpn");
        let sub = audio_tracks("VidStreaming", &renditions, "ja-JP");
        let dub = audio_tracks("VidStreaming", &renditions, "en-US");

        assert!(sub[0].default);
        assert!(!sub[1].default);
        assert!(!dub[0].default);
        assert!(dub[1].default);
        assert_eq!(dub[1].title.as_deref(), Some("English"));
    }

    #[test]
    fn an_hls_language_tag_matches_its_iso_code() {
        assert!(same_language("ja-JP", "jpn"));
        assert!(same_language("en-US", "eng"));
        assert!(same_language("eng", "en"));
        assert!(!same_language("ja", "eng"));
    }

    /// Live end-to-end probe of the real site. Run with
    /// `cargo test --lib live_catalog_and_stream_probe -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore = "live KickAssAnime probe"]
    async fn live_catalog_and_stream_probe() {
        let client = KickAssAnimeClient::with_proxy(None).expect("client");
        let page = client
            .search("frieren", Some(1), &AnimeLibSearchFilters::default())
            .await
            .expect("search");
        println!("SEARCH items={}", page.items.len());
        let show = page.items.first().expect("result").clone();
        println!("SHOW {} {} cover={:?}", show.id, show.title, show.cover);

        let title = client.show(&show.slug_url).await.expect("show");
        println!(
            "EPISODES {} first={:?}",
            title.episodes.len(),
            title.episodes.first()
        );
        let episode = title.episodes.first().expect("episode");
        let players = client.players(&episode.id).await.expect("players");
        println!(
            "PLAYERS {}",
            players
                .iter()
                .map(|row| row.id.clone())
                .collect::<Vec<_>>()
                .join(", ")
        );

        let variant_id = format!("{}:{}", players[0].player, players[0].id);
        println!("VARIANT {variant_id}");
        let sources = client
            .stream_sources(&episode.id, &variant_id)
            .await
            .expect("sources");
        for source in &sources {
            println!(
                "SOURCE {} {} {} hls={:?} audio={:?} subs={}",
                source.quality,
                source.r#type,
                source.url,
                source.hls_bitrate,
                source
                    .audio_tracks
                    .iter()
                    .map(|track| (track.language.clone(), track.default))
                    .collect::<Vec<_>>(),
                source.subtitles.len()
            );
        }
        assert!(
            sources.iter().any(|source| source.quality == "1080p"),
            "the probe title should offer 1080p"
        );
        assert!(
            sources.iter().all(|source| source.hls_bitrate.is_some()),
            "every quality row should pin its master rendition"
        );
        assert!(
            sources[0].audio_tracks.iter().any(|track| track.default),
            "the selected voice should have an audio track"
        );
    }

    #[test]
    fn image_urls_use_the_site_path() {
        let image = Image {
            formats: vec!["jpeg".to_string(), "webp".to_string()],
            hq: "sousou-no-frieren-f6d4-hq".to_string(),
        };

        assert_eq!(
            image_url("poster", &image).as_deref(),
            Some("https://kaa.al/image/poster/sousou-no-frieren-f6d4-hq.webp")
        );
        assert_eq!(
            image_url(
                "poster",
                &Image {
                    formats: vec![],
                    hq: "x".to_string()
                }
            )
            .as_deref(),
            Some("https://kaa.al/image/poster/x.jpg")
        );
        assert_eq!(image_url("poster", &Image::default()), None);
    }
}
