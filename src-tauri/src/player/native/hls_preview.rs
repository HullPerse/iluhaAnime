use super::{
    host::{playback_settings, runtime_dll},
    provider_subtitles::SubtitleCache,
    stream_progress::StreamProgress,
    NativeAppearance,
};
use crate::discord::NativePlayerPresence;
use crate::player::{
    options::{header_fields, mpv_proxy},
    state::StreamOpen,
    watch,
};
use crate::stream::{self as catalog, AnimeLibSourcesInput};
use iluha_native_player::presence::PresenceMedia;
use iluha_native_player::sections::{ProviderMarker, SectionKind};
use iluha_native_player::smtc::SmtcMedia;
use iluha_native_player::{
    HlsOptions, PlaybackPhase, PlaybackSettings, PlaybackState, PositionSample,
};
use iluha_player_ui::{
    Appearance, CatalogVoices, HlsPlayback, HlsRenditions, HlsVariant, HttpPlayback,
    RefreshRenditions,
};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

type StreamPresence = Arc<Mutex<NativePlayerPresence>>;

fn stream_presence(
    app: &tauri::AppHandle,
    appearance: Option<&NativeAppearance>,
) -> StreamPresence {
    Arc::new(Mutex::new(NativePlayerPresence::new(
        app.clone(),
        appearance.is_some_and(|appearance| appearance.parse_titles_player),
    )))
}

fn catalog_presence(stream: &StreamOpen) -> PresenceMedia {
    PresenceMedia::Stream {
        title: stream.media_title.clone(),
        episode_number: Some(stream.episode_number),
        episode_title: stream.episode_title.clone(),
        anilist_id: stream.anilist_id,
    }
}

fn catalog_smtc(stream: &StreamOpen) -> SmtcMedia {
    SmtcMedia::Stream {
        title: stream.media_title.clone(),
        episode_number: Some(stream.episode_number),
        episode_title: stream.episode_title.clone(),
    }
}

fn provider_markers(
    sections: Option<catalog::anime_lib_models::ProviderSections>,
) -> Vec<ProviderMarker> {
    let Some(sections) = sections else {
        return Vec::new();
    };
    [
        (SectionKind::Opening, sections.opening),
        (SectionKind::Ending, sections.ending),
    ]
    .into_iter()
    .filter_map(|(kind, range)| {
        let [start, end] = range?;
        Some(ProviderMarker {
            episode_key: None,
            timeline_key: None,
            kind,
            start,
            end,
        })
    })
    .collect()
}

pub(super) fn catalog_variants(stream: &StreamOpen) -> Result<(Vec<HlsVariant>, usize), String> {
    let mut variants: Vec<_> = stream
        .sources
        .iter()
        .filter(|source| is_hls(&source.r#type, &source.url))
        .map(|source| HlsVariant {
            localized: false,
            url: source.url.clone(),
            label: source.label.clone(),
            bitrate: source.hls_bitrate,
            headers: source.headers.as_ref().map(header_fields),
            provider_sections: provider_markers(source.provider_sections),
        })
        .collect();
    let selected = match variants.iter().position(|variant| {
        variant.url == stream.media_url
            && variant.bitrate == stream.hls_bitrate
            && variant.label == stream.quality
    }) {
        Some(index) => index,
        None if variants
            .iter()
            .any(|variant| variant.url == stream.media_url)
            || reqwest::Url::parse(&stream.media_url).is_ok_and(|url| {
                url.username().is_empty()
                    && url.password().is_none()
                    && url.path().to_ascii_lowercase().ends_with(".m3u8")
            }) =>
        {
            variants.push(HlsVariant {
                localized: false,
                url: stream.media_url.clone(),
                label: stream.quality.clone(),
                bitrate: stream.hls_bitrate,
                headers: None,
                provider_sections: Vec::new(),
            });
            variants.len() - 1
        }
        None => return Err("Нативный предпросмотр пока поддерживает только HLS".into()),
    };
    Ok((variants, selected))
}

pub(super) fn open(
    app: tauri::AppHandle,
    stream: StreamOpen,
    (mut variants, selected): (Vec<HlsVariant>, usize),
    _context_menu: bool,
    appearance: Option<NativeAppearance>,
    window: iluha_player_ui::WindowSession,
) -> Result<(), String> {
    let dll = runtime_dll(&app)?;
    let localized_dir = (stream.source_id == "kickassanime"
        && variants[selected].bitrate.is_some())
    .then(|| tempfile::Builder::new().prefix("iluha_hls_").tempdir().ok())
    .flatten();
    if let Some(dir) = &localized_dir {
        let mut selected_stream = stream.clone();
        selected_stream.media_url = variants[selected].url.clone();
        selected_stream.hls_bitrate = variants[selected].bitrate;
        let localized = tauri::async_runtime::block_on(crate::player::hls::localize_native(
            &selected_stream,
            dir.path().to_owned(),
        ));
        if localized.media_url != selected_stream.media_url {
            variants[selected].localized = true;
            variants[selected].url = localized.media_url;
            variants[selected].bitrate = localized.hls_bitrate;
        }
    }
    let proxy = media_proxy(stream.proxy_url.as_deref())?;
    let alternate_proxy = alternate_media_proxy(&proxy, stream.catalog_proxy_url.as_deref())?;
    let subtitle_cache = Arc::new(SubtitleCache::new(app.clone()));
    let subtitles = subtitle_cache.options(&stream.subtitles, &proxy);
    let catalog = CatalogSource::new(&stream, subtitle_cache);
    let voices = catalog_voices(&stream, catalog.as_ref())?;
    let refresh = catalog.as_ref().map(|catalog| {
        catalog.refresher(
            stream.variant_id.clone(),
            proxy.clone(),
            alternate_proxy.clone(),
        )
    });
    let settings = playback_settings(
        &app,
        appearance
            .as_ref()
            .map(|value| &value.startup)
            .unwrap_or(&Default::default()),
    )?;
    let progress = StreamProgress::new(
        app.clone(),
        stream.watch_key.clone(),
        Some(&stream),
        settings,
    )?;
    let save = progress.into_observer();
    let mut renditions = HlsRenditions {
        voice_id: stream.variant_id.clone(),
        variants,
        selected,
        subtitles,
        refresh,
        options: HlsOptions {
            headers: header_fields(&stream.headers),
            proxy,
            alternate_proxy,
            audio_language: stream.audio_language.clone().unwrap_or_default(),
            bitrate: stream.hls_bitrate,
            ..HlsOptions::default()
        },
    };
    let resume = stream_resume(&app, &stream, &mut renditions, stream.paused);
    let presence = stream_presence(&app, appearance.as_ref());
    let observe_presence = presence.clone();
    let media = catalog_presence(&stream);
    let episodes = catalog_queue(&app, &stream, catalog.as_ref(), settings, presence.clone());
    let mut_latest = Arc::new(Mutex::new(None::<PlaybackState>));
    let result = iluha_player_ui::play_hls_catalog(
        &dll,
        HlsPlayback {
            title: format!("{} · {}", stream.media_title, stream.episode_number),
            renditions,
            voices,
            smtc: Some(catalog_smtc(&stream)),
        },
        episodes,
        settings,
        resume,
        Appearance {
            eof: stream
                .native_queue
                .as_ref()
                .and_then(|queue| iluha_player_ui::EndAction::from_setting(&queue.eof_mode)),
            ..preview_appearance(appearance, window)
        },
        move |state: PlaybackState| {
            observe_presence
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner)
                .observe(&media, &state);
            if state.phase == PlaybackPhase::Ready && !state.seeking && state.position.is_some() {
                let mut latest = mut_latest
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                let width =
                    |state: &PlaybackState| state.media_info.as_ref().and_then(|info| info.width);
                if latest.as_ref().is_none_or(|old| {
                    width(old) != width(&state)
                        || old.paused != state.paused
                        || old.audio != state.audio
                        || old.subtitles != state.subtitles
                        || old.provider_subtitle != state.provider_subtitle
                        || old.position.map(|p| (p.seconds * 4.0) as u64)
                            != state.position.map(|p| (p.seconds * 4.0) as u64)
                }) {
                    tracing::debug!(position=?state.position.map(|p| p.seconds), width=?width(&state),
                        paused=?state.paused, audio=?state.audio, subtitles=?state.subtitles,
                        provider_subtitle=?state.provider_subtitle.as_ref().map(|track| track.id.as_str()),
                        buffered=?state.buffered_ahead_seconds, live=state.live,
                        window=?state.live_window.map(|span| (span.start, span.end)), "native HLS state");
                }
                *latest = Some(state.clone());
            }
            save(state);
        },
    );
    presence
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .close();
    drop(localized_dir);
    result
}

fn stream_resume(
    app: &tauri::AppHandle,
    stream: &StreamOpen,
    renditions: &mut HlsRenditions,
    paused: bool,
) -> PlaybackState {
    use iluha_native_player::TrackSelection;
    let prefs = catalog::prefs::load(app, &stream.source_id, &stream.media_id);
    if let Some(prefs) = &prefs {
        if !prefs.audio_lang.is_empty() {
            renditions
                .options
                .audio_language
                .clone_from(&prefs.audio_lang);
        }
        renditions
            .options
            .subtitle_language
            .clone_from(&prefs.sub_lang);
        if prefs.sub_enabled && !prefs.sub_lang.is_empty() {
            if let Some(preferred) = renditions
                .subtitles
                .iter()
                .position(|track| track.label.eq_ignore_ascii_case(&prefs.sub_lang))
            {
                for (index, track) in renditions.subtitles.iter_mut().enumerate() {
                    track.is_default = index == preferred;
                }
            }
        }
    }
    renditions.options.voice_id.clone_from(&renditions.voice_id);
    let saved = watch::load(app, &stream.watch_key);
    PlaybackState {
        paused: Some(paused),
        subtitles: prefs
            .filter(|prefs| !prefs.sub_enabled)
            .map(|_| TrackSelection::Off),
        audio_delay: saved.as_ref().and_then(|state| state.audio_delay),
        subtitle_delay: saved.as_ref().and_then(|state| state.sub_delay),
        position: stream
            .resume
            .or_else(|| {
                saved
                    .as_ref()
                    .filter(|state| state.position >= 5.0 && state.position + 10.0 < state.duration)
                    .map(|state| state.position)
            })
            .filter(|value| value.is_finite() && *value > 0.0)
            .map(|seconds| PositionSample {
                seconds,
                observed_at: Instant::now(),
            }),
        ..PlaybackState::default()
    }
}

fn preview_appearance(
    appearance: Option<NativeAppearance>,
    window: iluha_player_ui::WindowSession,
) -> Appearance {
    let mut appearance = appearance.map_or_else(Appearance::default, |value| Appearance {
        pause_on_video_click: value.pause_on_video_click,
        always_on_top: value.startup.always_on_top,
        output: value.startup.output,
        chapter_offset: value.chapter_offset,
        auto_hide: value.auto_hide,
        loupe_enabled: value.loupe_enabled.unwrap_or(true),
        shortcuts: value.shortcuts,
        smtc_enabled: value.smtc_enabled,
        ..Appearance::default()
    });
    appearance.window_session = Some(window);
    appearance
}

fn http_url(url: &str) -> bool {
    reqwest::Url::parse(url).is_ok_and(|url| {
        matches!(url.scheme(), "http" | "https")
            && url.has_host()
            && url.username().is_empty()
            && url.password().is_none()
    })
}

fn is_hls(kind: &str, url: &str) -> bool {
    (kind.eq_ignore_ascii_case("hls") || kind.eq_ignore_ascii_case("m3u8")) && http_url(url)
}

pub(super) fn media_proxy(proxy: Option<&str>) -> Result<String, String> {
    let Some(proxy) = proxy.map(str::trim).filter(|proxy| !proxy.is_empty()) else {
        return Ok(String::new());
    };
    let proxy = mpv_proxy(proxy);
    let url = reqwest::Url::parse(&proxy).map_err(|_| "invalid playback proxy URL")?;
    if !matches!(
        url.scheme(),
        "http" | "https" | "socks4" | "socks4a" | "socks5" | "socks5h"
    ) || !url.has_host()
    {
        return Err("unsupported playback proxy URL".into());
    }
    Ok(proxy)
}

fn alternate_media_proxy(
    primary: &str,
    catalog_proxy: Option<&str>,
) -> Result<Option<String>, String> {
    if !primary.is_empty() {
        return Ok(Some(String::new()));
    }
    let alternate = media_proxy(catalog_proxy)?;
    Ok((!alternate.is_empty()).then_some(alternate))
}

fn catalog_voices(
    stream: &StreamOpen,
    catalog: Option<&Arc<CatalogSource>>,
) -> Result<Option<CatalogVoices>, String> {
    let Some(catalog) = catalog.cloned() else {
        return Ok(None);
    };
    let mut ids = Vec::new();
    let mut names = Vec::new();
    for row in stream
        .variants
        .iter()
        .filter(|row| row.separate_stream)
        .take(128)
    {
        let id = format!("{}:{}", row.player, row.id);
        if id.len() > 256 || id.chars().any(char::is_control) || ids.contains(&id) {
            continue;
        }
        let name: String = row
            .name
            .chars()
            .filter(|ch| !ch.is_control())
            .take(160)
            .collect();
        if !name.trim().is_empty() {
            ids.push(id);
            names.push(name);
        }
    }
    let selected = ids.iter().position(|id| id == &stream.variant_id);
    if ids.is_empty() || (ids.len() == 1 && selected.is_some()) {
        return Ok(None);
    }
    let proxy = media_proxy(catalog.proxy.as_deref())?;
    let resolve = Arc::new(move |index: usize, quality: String| {
        let id = ids.get(index).ok_or("Озвучка недоступна")?;
        let proxy = if id.starts_with("Kodik:") {
            String::new()
        } else {
            proxy.clone()
        };
        let alternate = alternate_media_proxy(&proxy, catalog.proxy.as_deref())?;
        catalog.renditions(id, &quality, false, proxy, alternate)
    });
    Ok(Some(CatalogVoices {
        names,
        selected,
        resolve,
    }))
}

struct CatalogSource {
    kickass: bool,
    episode: String,
    proxy: Option<String>,
    subtitle_cache: Arc<SubtitleCache>,
}

impl CatalogSource {
    fn new(stream: &StreamOpen, subtitle_cache: Arc<SubtitleCache>) -> Option<Arc<Self>> {
        let kickass = match stream.source_id.as_str() {
            "animelib" => false,
            "kickassanime" => true,
            _ => return None,
        };
        Some(Arc::new(Self {
            kickass,
            episode: stream.episode_id.clone(),
            proxy: stream.catalog_proxy_url.clone(),
            subtitle_cache,
        }))
    }

    fn refresher(
        self: &Arc<Self>,
        id: String,
        proxy: String,
        alternate: Option<String>,
    ) -> RefreshRenditions {
        let catalog = self.clone();
        Arc::new(move |quality, token| {
            let (send, receive) = iluha_player_ui::rendition_updates();
            let catalog = catalog.clone();
            let (id, proxy, alternate) = (id.clone(), proxy.clone(), alternate.clone());
            tauri::async_runtime::spawn(async move {
                tokio::select! {
                    () = token.cancelled() => {}
                    result = catalog.resolve(&id, &quality, true, proxy, alternate) => {
                        let _ = send.try_send(result);
                    }
                }
            });
            receive
        })
    }

    fn renditions(
        self: &Arc<Self>,
        id: &str,
        quality: &str,
        refresh: bool,
        proxy: String,
        alternate: Option<String>,
    ) -> Result<HlsRenditions, String> {
        tauri::async_runtime::block_on(self.resolve(id, quality, refresh, proxy, alternate))
    }

    async fn resolve(
        self: &Arc<Self>,
        id: &str,
        quality: &str,
        refresh: bool,
        proxy: String,
        alternate: Option<String>,
    ) -> Result<HlsRenditions, String> {
        let input = AnimeLibSourcesInput {
            episode_id: self.episode.clone(),
            variant_id: id.to_owned(),
            refresh,
        };
        let started = Instant::now();
        let sources = tokio::time::timeout(Duration::from_secs(20), async {
            if self.kickass {
                catalog::kickassanime_stream_sources(input, self.proxy.clone(), None).await
            } else {
                catalog::anime_lib_stream_sources(input, self.proxy.clone(), None).await
            }
        })
        .await
        .map_err(|_| "Истекло время ожидания озвучки")?
        .map_err(|_| "Не удалось получить ссылку на озвучку")?;
        tracing::debug!(
            kickass = self.kickass,
            refresh,
            ms = started.elapsed().as_secs_f64() * 1000.0,
            "native catalog source resolved"
        );
        let refresh = self.refresher(id.to_owned(), proxy.clone(), alternate.clone());
        voice_renditions(
            sources,
            id,
            quality,
            proxy,
            alternate,
            &self.subtitle_cache,
            refresh,
        )
    }
}

fn catalog_queue(
    app: &tauri::AppHandle,
    stream: &StreamOpen,
    catalog: Option<&Arc<CatalogSource>>,
    settings: PlaybackSettings,
    presence: StreamPresence,
) -> Option<iluha_player_ui::CatalogEpisodes> {
    let queue = stream.native_queue.as_ref()?;
    let catalog = catalog?.clone();
    let mut ids = std::collections::HashSet::new();
    let mut episodes: Vec<_> = queue
        .episodes
        .iter()
        .take(2048)
        .filter(|episode| {
            !episode.id.is_empty()
                && episode.id.len() <= 128
                && !episode.id.chars().any(char::is_control)
                && ids.insert(&episode.id)
        })
        .cloned()
        .collect();
    episodes.sort_by_key(|episode| episode.number);
    let selected = episodes
        .iter()
        .position(|episode| episode.id == stream.episode_id)?;
    let labels = episodes
        .iter()
        .map(|episode| {
            let title: String = episode
                .title
                .as_deref()
                .unwrap_or("")
                .chars()
                .filter(|ch| !ch.is_control())
                .take(200)
                .collect();
            if title.is_empty() {
                format!("Серия {}", episode.number)
            } else {
                format!("Серия {}: {title}", episode.number)
            }
        })
        .collect();
    let pause_next = queue.pause_next;
    let app = app.clone();
    let mut stream = stream.clone();
    // The explicit resume belongs to the initially opened episode. Neighbors
    // resolve their own watch key even when their descriptors were prefetched.
    stream.resume = None;
    stream.native_queue = None;
    stream.sources.clear();
    stream.variants.clear();
    stream.subtitles.clear();
    let advance_on_eof = queue.eof_mode == "next";
    let repeat_on_eof = queue.eof_mode == "repeat";
    let prefetch = queue.prefetch;
    let resolve = Arc::new(
        move |index: usize,
              quality: String,
              voice_id: String,
              token: tokio_util::sync::CancellationToken| {
            let (send, receive) = iluha_player_ui::catalog_episode_updates();
            if let Some(episode) = episodes.get(index).cloned() {
                let catalog = catalog.clone();
                let app = app.clone();
                let stream = stream.clone();
                let presence = presence.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::select! {
                        () = token.cancelled() => {}
                        result = resolve_episode(app, stream, catalog, episode, quality, voice_id, pause_next, settings, presence) => {
                            let _ = send.try_send(result);
                        }
                    }
                });
            }
            receive
        },
    );
    Some(iluha_player_ui::CatalogEpisodes {
        labels,
        selected,
        advance_on_eof,
        repeat_on_eof,
        prefetch,
        resolve,
    })
}

#[allow(clippy::too_many_arguments)]
async fn resolve_episode(
    app: tauri::AppHandle,
    mut stream: StreamOpen,
    series: Arc<CatalogSource>,
    episode: crate::player::state::NativeStreamEpisode,
    quality: String,
    voice_id: String,
    pause: bool,
    settings: PlaybackSettings,
    presence: StreamPresence,
) -> Result<iluha_player_ui::CatalogEpisodeOpen, String> {
    let input = catalog::AnimeLibPlayersInput {
        episode_id: episode.id.clone(),
    };
    let voices = tokio::time::timeout(Duration::from_secs(15), async {
        if series.kickass {
            catalog::kickassanime_players(input, series.proxy.clone(), None).await
        } else {
            catalog::anime_lib_players(input, series.proxy.clone(), None).await
        }
    })
    .await
    .map_err(|_| "Истекло время ожидания списка озвучек")??;
    let source = Arc::new(CatalogSource {
        kickass: series.kickass,
        episode: episode.id.clone(),
        proxy: series.proxy.clone(),
        subtitle_cache: series.subtitle_cache.clone(),
    });
    stream.episode_id = episode.id;
    stream.episode_number = episode.number;
    stream.episode_title = episode.title.unwrap_or_default();
    stream.watch_key = format!(
        "stream:{}:{}:{}",
        stream.source_id, stream.media_id, stream.episode_id
    );
    stream.variants = voices
        .into_iter()
        .map(|row| crate::player::state::StreamVariantRow {
            id: row.id,
            name: row.name,
            language: row.language,
            separate_stream: row.separate_stream,
            player: row.player,
            source_url: row.source_url,
        })
        .collect();
    let preferred = if voice_id.is_empty() {
        &stream.variant_id
    } else {
        &voice_id
    };
    let mut ids: Vec<_> = stream
        .variants
        .iter()
        .take(128)
        .map(|row| format!("{}:{}", row.player, row.id))
        .collect();
    ids.sort_by_key(|id| id != preferred);
    let mut renditions = None;
    for id in ids.into_iter().take(3) {
        let catalog_proxy = media_proxy(series.proxy.as_deref())?;
        let proxy = if id.starts_with("Kodik:") {
            String::new()
        } else {
            catalog_proxy
        };
        let alternate = alternate_media_proxy(&proxy, series.proxy.as_deref())?;
        if let Ok(value) = source.resolve(&id, &quality, false, proxy, alternate).await {
            stream.variant_id = id;
            renditions = Some(value);
            break;
        }
    }
    let mut renditions =
        renditions.ok_or("Для эпизода нет HLS-потока. Откройте его в основном плеере.")?;
    let voices = catalog_voices(&stream, Some(&source))?;
    tokio::task::spawn_blocking(move || {
        let resume = stream_resume(&app, &stream, &mut renditions, pause);
        let progress = StreamProgress::new(app, stream.watch_key.clone(), Some(&stream), settings)?;
        let media = catalog_presence(&stream);
        let save = progress.into_observer();
        Ok(iluha_player_ui::CatalogEpisodeOpen {
            playback: HlsPlayback {
                title: format!("{} · {}", stream.media_title, stream.episode_number),
                renditions,
                voices,
                smtc: Some(catalog_smtc(&stream)),
            },
            resume,
            observe: Arc::new(move |state| {
                presence
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner)
                    .observe(&media, &state);
                save(state);
            }),
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

fn voice_renditions(
    sources: Vec<catalog::anime_lib_models::StreamVariant>,
    id: &str,
    quality: &str,
    proxy: String,
    alternate_proxy: Option<String>,
    subtitle_cache: &Arc<SubtitleCache>,
    refresh: RefreshRenditions,
) -> Result<HlsRenditions, String> {
    fn rank(label: &str) -> u32 {
        label
            .chars()
            .filter(char::is_ascii_digit)
            .collect::<String>()
            .parse()
            .unwrap_or(0)
    }
    let mut sources: Vec<_> = sources
        .into_iter()
        .filter(|source| is_hls(&source.r#type, &source.url))
        .collect();
    sources.sort_by_cached_key(|source| std::cmp::Reverse(rank(&source.label)));
    let preferred = rank(quality);
    let selected = sources
        .iter()
        .position(|source| source.label == quality)
        .or_else(|| {
            if preferred == 0 {
                Some(0)
            } else {
                sources
                    .iter()
                    .position(|source| {
                        let rank = rank(&source.label);
                        rank > 0 && rank <= preferred
                    })
                    .or_else(|| sources.len().checked_sub(1))
            }
        })
        .unwrap_or(0);
    let source = sources
        .get(selected)
        .ok_or("У этой озвучки нет доступного HLS-потока")?;
    let subtitles = subtitle_cache.options(&source.subtitles, &proxy);
    let audio_language = source
        .audio_tracks
        .iter()
        .find(|track| track.default)
        .or_else(|| source.audio_tracks.first())
        .map(|track| track.language.trim())
        .filter(|lang| {
            let mut parts = lang.split('-');
            parts.next().is_some_and(|first| {
                (2..=3).contains(&first.len())
                    && first.bytes().all(|byte| byte.is_ascii_alphabetic())
            }) && parts.all(|part| {
                (2..=8).contains(&part.len())
                    && part.bytes().all(|byte| byte.is_ascii_alphanumeric())
            }) && !lang.eq_ignore_ascii_case("sub")
                && !lang.eq_ignore_ascii_case("dub")
        })
        .unwrap_or_default()
        .into();
    let variants = sources
        .iter()
        .map(|source| HlsVariant {
            localized: false,
            label: source.label.clone(),
            url: source.url.clone(),
            bitrate: source.hls_bitrate,
            headers: Some(header_fields(&source.headers)),
            provider_sections: provider_markers(source.provider_sections),
        })
        .collect();
    Ok(HlsRenditions {
        voice_id: id.to_owned(),
        selected,
        subtitles,
        variants,
        refresh: Some(refresh),
        options: HlsOptions {
            proxy,
            alternate_proxy,
            audio_language,
            voice_id: id.to_owned(),
            ..HlsOptions::default()
        },
    })
}

pub(super) fn open_http(
    app: tauri::AppHandle,
    url: reqwest::Url,
    context_menu: bool,
    appearance: Option<NativeAppearance>,
    window: iluha_player_ui::WindowSession,
    network: iluha_native_player::HttpOptions,
) -> Result<(), String> {
    let dll = runtime_dll(&app)?;
    let ca_file = crate::player::network::native_ca_file(&app)?;
    let settings = playback_settings(
        &app,
        appearance
            .as_ref()
            .map(|value| &value.startup)
            .unwrap_or(&Default::default()),
    )?;
    let watch_key = if url.as_str().len() <= 480 {
        url.as_str().to_owned()
    } else {
        use sha2::{Digest, Sha256};
        format!(
            "native-http:v1:{}",
            hex::encode(Sha256::digest(url.as_str()))
        )
    };
    let saved = watch::load(&app, &watch_key);
    let progress = StreamProgress::new(app.clone(), watch_key, None, settings)?;
    let save = progress.observer();
    let mut resume = PlaybackState {
        paused: Some(false),
        ..Default::default()
    };
    if let Some(saved) = saved {
        resume.position =
            (saved.position.is_finite() && saved.position > 0.0).then(|| PositionSample {
                seconds: saved.position,
                observed_at: Instant::now(),
            });
        resume.audio_delay = saved.audio_delay;
        resume.subtitle_delay = saved.sub_delay;
    }
    let latest = Arc::new(Mutex::new(None::<PlaybackState>));
    let published = latest.clone();
    let presence = stream_presence(&app, appearance.as_ref());
    let observe_presence = presence.clone();
    let title = url.host_str().unwrap_or_default().to_owned();
    let media = PresenceMedia::Stream {
        title: title.clone(),
        episode_number: None,
        episode_title: String::new(),
        anilist_id: None,
    };
    let result = iluha_player_ui::play_http(
        &dll,
        HttpPlayback {
            title,
            url: url.into(),
            ca_file,
            options: network,
        },
        settings,
        resume,
        preview_appearance(appearance, window),
        context_menu,
        move |state| {
            observe_presence
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner)
                .observe(&media, &state);
            save(&state);
            if state.phase != PlaybackPhase::Ready || state.seeking || state.position.is_none() {
                return;
            }
            let mut latest = published
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            if latest.as_ref().is_none_or(|old| {
                old.icy_title != state.icy_title
                    || old.audio != state.audio
                    || old.paused != state.paused
                    || old.position.map(|p| p.seconds as u64)
                        != state.position.map(|p| p.seconds as u64)
            }) {
                tracing::debug!(position=?state.position.map(|p| p.seconds), duration=?state.duration_seconds,
                    live=state.live, paused=?state.paused, audio=?state.audio,
                    icy=state.icy_title.is_some(), "native HTTP playback");
            }
            *latest = Some(state);
        },
    );
    presence
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .close();
    progress.finish()?;
    result
}
