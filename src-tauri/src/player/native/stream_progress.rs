use super::host::SETTINGS_KEY;
use crate::app_db::{self, cache::put_app_cache_batch, stream_history::StreamHistoryEntry};
use crate::player::{
    state::StreamOpen,
    watch::{self, WatchState, WATCH_NAMESPACE},
};
use crate::stream::prefs::{self, StreamActiveKind, StreamPrefs};
use iluha_native_player::{
    ui_host::TrackKind, PlaybackPhase, PlaybackSettings, PlaybackState, TrackSelection,
};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::AppHandle;

const CHECKPOINT_INTERVAL: Duration = Duration::from_secs(10);

struct Pending {
    latest: Option<PlaybackState>,
    due: Instant,
}

pub(super) struct StreamProgress {
    pending: Arc<Mutex<Pending>>,
    send: mpsc::SyncSender<Option<PlaybackState>>,
    worker: thread::JoinHandle<Result<(), String>>,
}

impl StreamProgress {
    pub(super) fn new(
        app: AppHandle,
        key: String,
        stream: Option<&StreamOpen>,
        settings: PlaybackSettings,
    ) -> Result<Self, String> {
        let history = stream
            .filter(|stream| !stream.slug.is_empty())
            .map(|stream| StreamHistoryEntry {
                anime_id: stream.media_id.clone(),
                episode_id: stream.episode_id.clone(),
                slug: stream.slug.clone(),
                title: stream.media_title.clone(),
                cover: stream.cover.clone(),
                anilist_id: stream.anilist_id,
                episode_number: stream.episode_number,
                episode_title: (!stream.episode_title.is_empty())
                    .then(|| stream.episode_title.clone()),
                episode_cover: None,
                position: 0.0,
                duration: 0.0,
                updated_at: 0,
            });
        let identity = stream.map(|stream| {
            (
                stream.source_id.clone(),
                stream.media_id.clone(),
                stream.variants.clone(),
            )
        });
        let (send, receive) = mpsc::sync_channel(1);
        let pending = Arc::new(Mutex::new(Pending {
            latest: None,
            due: Instant::now(),
        }));
        let worker_pending = Arc::clone(&pending);
        let worker = thread::Builder::new()
            .name("native-stream-save".into())
            .spawn(move || {
                while let Ok(point) = receive.recv() {
                    let Some(point) = point else { break };
                    if let Err(error) = persist(&app, &key, history.as_ref(), settings, &point) {
                        tracing::warn!("native stream progress could not be saved: {error}");
                    }
                    save_preferences(&app, identity.as_ref(), &point);
                }
                let latest = worker_pending
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner)
                    .latest
                    .take();
                if let Some(latest) = latest {
                    persist(&app, &key, history.as_ref(), settings, &latest)?;
                    save_preferences(&app, identity.as_ref(), &latest);
                }
                Ok(())
            })
            .map_err(|error| error.to_string())?;
        Ok(Self {
            pending,
            send,
            worker,
        })
    }

    pub(super) fn observer(&self) -> impl Fn(&PlaybackState) + use<> {
        let pending = Arc::clone(&self.pending);
        let send = self.send.clone();
        move |state| {
            if state.phase != PlaybackPhase::Ready || state.seeking || state.position.is_none() {
                return;
            }
            let now = Instant::now();
            let mut pending = pending
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            let changed = pending.latest.as_ref().is_some_and(|last| {
                last.paused != state.paused
                    || last.audio != state.audio
                    || last.subtitles != state.subtitles
                    || last.stream_choice != state.stream_choice
                    || last
                        .position
                        .zip(state.position)
                        .is_some_and(|(a, b)| (a.seconds - b.seconds).abs() >= 4.0)
            });
            if (changed || now >= pending.due) && send.try_send(Some(state.clone())).is_ok() {
                pending.due = now + CHECKPOINT_INTERVAL;
            }
            pending.latest = Some(state.clone());
        }
    }

    pub(super) fn into_observer(self) -> iluha_player_ui::ObservePlayback {
        let observe = self.observer();
        Arc::new(move |state| {
            let _keep_alive = &self;
            observe(&state);
        })
    }

    pub(super) fn finish(self) -> Result<(), String> {
        self.send.send(None).map_err(|error| error.to_string())?;
        self.worker
            .join()
            .map_err(|_| "Не удалось завершить сохранение потока".to_owned())?
    }
}

fn persist(
    app: &AppHandle,
    key: &str,
    history: Option<&StreamHistoryEntry>,
    settings: PlaybackSettings,
    state: &PlaybackState,
) -> Result<(), String> {
    let settings = serde_json::to_string(&PlaybackSettings {
        volume: state.volume.unwrap_or(settings.volume).clamp(0.0, 100.0),
        muted: state.muted.unwrap_or(settings.muted),
        speed: state.speed.unwrap_or(settings.speed).clamp(0.25, 4.0),
        ..settings
    })
    .map_err(|error| error.to_string())?;
    let Some((position, duration)) =
        state
            .position
            .zip(state.duration_seconds)
            .filter(|(position, duration)| {
                !state.live
                    && position.seconds.is_finite()
                    && position.seconds >= 0.0
                    && duration.is_finite()
                    && *duration > 0.0
            })
    else {
        return put_app_cache_batch(app, &[(WATCH_NAMESPACE, SETTINGS_KEY, &settings)]);
    };
    let point = WatchState {
        position: position.seconds.min(duration),
        duration,
        audio_delay: state.audio_delay,
        sub_delay: state.subtitle_delay,
        updated_at: app_db::now_seconds(),
    };
    let path_key = watch::watch_key(key);
    let payload = serde_json::to_string(&point).map_err(|error| error.to_string())?;
    put_app_cache_batch(
        app,
        &[
            (WATCH_NAMESPACE, SETTINGS_KEY, &settings),
            (WATCH_NAMESPACE, &path_key, &payload),
        ],
    )?;
    if let Some(history) = history {
        app_db::stream_history::record(
            app,
            StreamHistoryEntry {
                position: point.position,
                duration,
                updated_at: point.updated_at,
                ..history.clone()
            },
        )?;
    }
    Ok(())
}

type PreferenceIdentity = (String, String, Vec<crate::player::state::StreamVariantRow>);

fn save_preferences(app: &AppHandle, identity: Option<&PreferenceIdentity>, state: &PlaybackState) {
    let (Some((source, media, variants)), Some(choice)) = (identity, &state.stream_choice) else {
        return;
    };
    let mut patch = StreamPrefs {
        source_id: source.clone(),
        media_id: media.clone(),
        quality: choice.quality.clone(),
        ..StreamPrefs::default()
    };
    let mut fields = vec!["quality".into()];
    if !choice.voice_id.is_empty() {
        let is_sub = variants
            .iter()
            .find(|row| choice.voice_id == format!("{}:{}", row.player, row.id))
            .is_some_and(|row| {
                if row.player == "AllAnime" {
                    return row.id.starts_with("sub:");
                }
                let has_subtitle_label = |text: &str| {
                    let text = text.to_lowercase();
                    text.contains("subtitle") || text.contains("субтит")
                };
                has_subtitle_label(&row.name)
                    || row.language.as_deref().is_some_and(has_subtitle_label)
            });
        if is_sub {
            patch.active_kind = StreamActiveKind::Sub;
            patch.sub_variant_id.clone_from(&choice.voice_id);
            fields.push("subVariantId".into());
        } else {
            patch.variant_id.clone_from(&choice.voice_id);
            fields.push("variantId".into());
        }
        fields.push("activeKind".into());
    }
    let track_language = |selection, kind| {
        let Some(TrackSelection::Id(id)) = selection else {
            return None;
        };
        let track = state
            .media_info
            .as_ref()?
            .tracks
            .iter()
            .find(|track| track.kind == kind && track.id == id)?;
        (!track.lang.is_empty()).then_some(track.lang.as_str())
    };
    if let Some(language) = track_language(state.audio, TrackKind::Audio) {
        patch.audio_lang = language.chars().take(32).collect();
        fields.push("audioLang".into());
    }
    if let Some(language) = state
        .provider_subtitle
        .as_ref()
        .map(|track| track.language.as_str())
        .or_else(|| track_language(state.subtitles, TrackKind::Sub))
        .filter(|language| !language.is_empty())
    {
        patch.sub_lang = language.chars().take(60).collect();
        patch.sub_enabled = true;
        fields.extend(["subLang".into(), "subEnabled".into()]);
    } else if state.subtitles == Some(TrackSelection::Off)
        && state
            .media_info
            .as_ref()
            .is_some_and(|info| info.tracks.iter().any(|track| track.kind == TrackKind::Sub))
    {
        patch.sub_enabled = false;
        fields.push("subEnabled".into());
    }
    if let Err(error) = prefs::save_fields(app, patch, Some(&fields)) {
        tracing::debug!("native stream preferences could not be saved: {error}");
    }
}
