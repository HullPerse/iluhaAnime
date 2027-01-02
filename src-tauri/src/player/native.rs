#[cfg(windows)]
mod folder_queue;
#[cfg(windows)]
mod identity;
#[cfg(windows)]
mod playlist;
#[cfg(windows)]
mod provider_subtitles;
#[cfg(windows)]
mod sections;
#[cfg(windows)]
mod stream_host;
#[cfg(windows)]
mod stream_progress;

#[cfg(windows)]
mod torrent_queue;

#[cfg(windows)]
use iluha_native_player::sections::{SectionFilterMode, SectionMode};

#[cfg(not(windows))]
#[derive(Default, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
enum SectionMode {
    #[default]
    Off,
    Missing,
    Prefer,
}

#[cfg(not(windows))]
#[derive(Default, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
enum SectionFilterMode {
    Off,
    Percent,
    #[default]
    On,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NativeTorrent {
    id: usize,
    info_hash: String,
}

#[derive(Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LocalRelease {
    episode_key: String,
    /// Only supply a key when the release's cut and time origin are known.
    timeline_key: Option<String>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NativeAppearance {
    pause_on_video_click: bool,
    #[serde(default)]
    video_extensions: Vec<String>,
    sidecars: Option<SidecarOptions>,
    #[serde(default)]
    section_detection: SectionMode,
    #[serde(default)]
    section_filter: SectionFilterMode,
    #[serde(default)]
    eof_mode: Option<String>,
    #[serde(default)]
    startup: NativeStartup,
    #[serde(default)]
    legacy_files: Vec<LegacyFilePreferences>,
    #[serde(default)]
    parse_titles_player: bool,
    #[serde(default)]
    chapter_offset: i8,
    #[serde(default)]
    auto_hide: bool,
    loupe_enabled: Option<bool>,
    #[serde(default = "default_smtc_enabled")]
    smtc_enabled: bool,
    #[cfg(windows)]
    shortcuts: Option<Vec<iluha_player_ui::Shortcut>>,
}

const fn default_smtc_enabled() -> bool {
    true
}

#[derive(serde::Serialize)]
pub struct AudioDevice {
    name: String,
    description: String,
}

#[tauri::command]
pub async fn player_audio_devices(app: tauri::AppHandle) -> Result<Vec<AudioDevice>, String> {
    #[cfg(windows)]
    {
        static PROBE: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);
        let permit = PROBE
            .try_acquire()
            .map_err(|_| "Список аудиоустройств уже обновляется")?;
        tokio::task::spawn_blocking(move || {
            let _permit = permit;
            let dll = host::runtime_dll(&app)?;
            let engine = iluha_native_player::ui_host::Engine::new(
                &dll,
                iluha_native_player::PlaybackSettings::default(),
                None,
                None,
            )
            .map_err(|_| "Не удалось получить список аудиоустройств")?;
            Ok(engine
                .audio_devices()
                .into_iter()
                .map(|device| AudioDevice {
                    name: device.name,
                    description: device.description,
                })
                .collect())
        })
        .await
        .map_err(|_| "Не удалось получить список аудиоустройств".to_owned())?
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        Ok(Vec::new())
    }
}

#[cfg(windows)]
pub fn is_active() -> bool {
    host::is_active()
}

#[cfg(not(windows))]
pub fn is_active() -> bool {
    false
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LegacyFilePreferences {
    path: std::path::PathBuf,
    position: Option<f64>,
    duration: Option<f64>,
    audio_id: Option<i64>,
    subtitle_id: Option<i64>,
    audio_key: Option<String>,
    subtitle_key: Option<String>,
    subtitles_off: bool,
    audio_delay: Option<f64>,
    subtitle_delay: Option<f64>,
}

#[derive(Default, serde::Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
struct NativeStartup {
    volume: Option<f64>,
    decoder: Option<String>,
    exact_seek: Option<bool>,
    always_on_top: bool,
    #[cfg(windows)]
    output: iluha_native_player::OutputSettings,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct SidecarOptions {
    auto_load_sidecar_tracks: bool,
    audio_extensions: Vec<String>,
    subtitle_extensions: Vec<String>,
    sidecar_scan_subfolders: bool,
}

#[tauri::command]
pub async fn player_open_native_local(
    app: tauri::AppHandle,
    path: String,
    queue: Option<Vec<String>>,
    torrent: Option<NativeTorrent>,
    settings: Option<serde_json::Value>,
    release: Option<LocalRelease>,
    appearance: Option<NativeAppearance>,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        use tauri::Manager;
        let torrent = if let Some(torrent) = torrent {
            let manager = crate::backend_manager(&app.state::<crate::TorrentBackend>()).await?;
            Some((torrent, manager))
        } else {
            None
        };
        host::open_latest(app.clone(), move |window| {
            host::open(
                app, &path, queue, torrent, settings, release, appearance, window,
            )
        })
        .await
    }
    #[cfg(not(windows))]
    {
        let _ = (
            app,
            path,
            queue,
            torrent.map(|torrent| (torrent.id, torrent.info_hash)),
            settings,
            release.map(|release| (release.episode_key, release.timeline_key)),
            appearance.map(|value| {
                (
                    value.pause_on_video_click,
                    value.video_extensions,
                    value.section_detection,
                    value.section_filter,
                    value.sidecars.map(|sidecars| {
                        (
                            sidecars.auto_load_sidecar_tracks,
                            sidecars.audio_extensions,
                            sidecars.subtitle_extensions,
                            sidecars.sidecar_scan_subfolders,
                        )
                    }),
                )
            }),
        );
        Err("Нативный плеер доступен только в Windows".to_owned())
    }
}

#[tauri::command]
pub async fn player_open_native_url(
    app: tauri::AppHandle,
    url: String,
    appearance: Option<NativeAppearance>,
    headers: Option<std::collections::BTreeMap<String, String>>,
    proxy_url: Option<String>,
) -> Result<(), String> {
    if url.len() > 8192 || url.bytes().any(|byte| byte <= b' ' || byte == 127) {
        return Err("Некорректная HTTP или HTTPS ссылка".into());
    }
    let url = reqwest::Url::parse(&url).map_err(|_| "Некорректная HTTP или HTTPS ссылка")?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.has_host()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Введите HTTP или HTTPS ссылку без логина и пароля".into());
    }
    #[cfg(windows)]
    {
        let headers = headers.unwrap_or_default();
        if headers.len() > 32
            || headers
                .iter()
                .map(|(name, value)| name.len() + value.len())
                .sum::<usize>()
                > 16 * 1024
            || headers.iter().any(|(name, value)| {
                reqwest::header::HeaderName::from_bytes(name.as_bytes()).is_err()
                    || reqwest::header::HeaderValue::from_str(value).is_err()
            })
        {
            return Err("Некорректные HTTP-заголовки".into());
        }
        let network = iluha_native_player::HttpOptions {
            headers: super::options::header_fields(&headers),
            proxy: stream_host::media_proxy(proxy_url.as_deref())?,
        };
        host::open_latest(app.clone(), move |window| {
            stream_host::open_http(app, url, appearance, window, network)
        })
        .await
    }
    #[cfg(not(windows))]
    {
        let _ = (app, url, appearance, headers, proxy_url);
        Err("Нативный плеер доступен только в Windows".to_owned())
    }
}

#[tauri::command]
pub async fn player_open_native_catalog(
    app: tauri::AppHandle,
    stream: super::state::StreamOpen,
    appearance: Option<NativeAppearance>,
) -> Result<(), String> {
    super::validation::stream(&stream)?;
    #[cfg(windows)]
    {
        let variants = stream_host::catalog_variants(&stream)?;
        host::open_latest(app.clone(), move |window| {
            stream_host::open(app, stream, variants, appearance, window)
        })
        .await
    }
    #[cfg(not(windows))]
    {
        let _ = (app, stream, appearance);
        Err("Нативный плеер доступен только в Windows".to_owned())
    }
}

#[cfg(windows)]
mod host {
    use super::super::watch::{self, WatchState, WATCH_NAMESPACE};
    use super::{torrent_queue, LocalRelease, NativeAppearance, NativeTorrent, SidecarOptions};
    use crate::app_db::{self, cache::put_app_cache_batch};
    use iluha_native_player::sections::{SectionFilterMode, SectionMode};
    use iluha_native_player::{
        ExternalTrack, LocalSidecars, PlaybackSettings, PlaybackState, PositionSample,
        ReleaseResume, TimelinePosition, TrackIdentity, TrackPreference, TrackSelection,
    };
    use serde::{Deserialize, Serialize};
    use std::collections::HashSet;
    use std::path::{Path, PathBuf};
    use std::sync::{mpsc, Arc, Mutex};
    use std::time::{Duration, Instant, SystemTime};
    use tauri::Manager;
    use tauri_plugin_dialog::DialogExt;

    pub(super) const SETTINGS_KEY: &str = "native-settings:v1";
    const TRACKS_PREFIX: &str = "native-tracks:v1:";
    const EPISODE_TRACKS_PREFIX: &str = "native-episode-tracks:v1:";
    const TIMELINE_PREFIX: &str = "native-timeline:v1:";
    const SAVE_INTERVAL: Duration = Duration::from_secs(10);
    const GEOMETRY_KEY: &str = "native-window:v1";
    const CONTROLS_KEY: &str = "native-controls:v1";
    type OpenResult = Result<(), String>;
    type OpenJob = Box<dyn FnOnce(iluha_player_ui::WindowSession) -> OpenResult + Send>;

    struct OpenRequest {
        job: OpenJob,
        reply: tokio::sync::oneshot::Sender<OpenResult>,
    }

    #[derive(Default)]
    struct OpenQueue {
        active: Option<iluha_player_ui::WindowInterrupt>,
        pending: Option<OpenRequest>,
    }

    static OPEN_QUEUE: Mutex<OpenQueue> = Mutex::new(OpenQueue {
        active: None,
        pending: None,
    });

    pub(super) fn is_active() -> bool {
        OPEN_QUEUE
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .active
            .is_some()
    }

    pub(super) async fn open_latest(
        app: tauri::AppHandle,
        job: impl FnOnce(iluha_player_ui::WindowSession) -> OpenResult + Send + 'static,
    ) -> OpenResult {
        let (reply, result) = tokio::sync::oneshot::channel();
        {
            let mut queue = OPEN_QUEUE
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            let request = OpenRequest {
                job: Box::new(job),
                reply,
            };
            if let Some(active) = &queue.active {
                active.close();
                if let Some(previous) = queue.pending.replace(request) {
                    let _ = previous.reply.send(Ok(()));
                }
            } else {
                let (window, interrupt) = iluha_player_ui::WindowSession::new(None);
                queue.active = Some(interrupt);
                tauri::async_runtime::spawn_blocking(move || open_pending(app, request, window));
            }
        }
        result.await.map_err(|error| error.to_string())?
    }

    fn open_pending(
        app: tauri::AppHandle,
        mut request: OpenRequest,
        mut window: iluha_player_ui::WindowSession,
    ) {
        let mut geometry = app_db::read_cached_payload(&app, WATCH_NAMESPACE, GEOMETRY_KEY)
            .ok()
            .flatten()
            .and_then(|value| serde_json::from_str(&value).ok());
        let mut controls = app_db::read_cached_payload(&app, WATCH_NAMESPACE, CONTROLS_KEY)
            .ok()
            .flatten()
            .and_then(|value| serde_json::from_str(&value).ok())
            .unwrap_or_default();
        loop {
            window.set_geometry(geometry);
            window.set_controls(controls);
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                (request.job)(window.clone())
            }))
            .unwrap_or_else(|_| Err("Нативный плеер завершился с ошибкой".into()));
            if let Some(next) = window.geometry().filter(|next| Some(*next) != geometry) {
                geometry = Some(next);
                if let Ok(payload) = serde_json::to_string(&next) {
                    if let Err(error) =
                        put_app_cache_batch(&app, &[(WATCH_NAMESPACE, GEOMETRY_KEY, &payload)])
                    {
                        tracing::warn!("native window geometry could not be saved: {error}");
                    }
                }
            }
            let next_controls = window.controls();
            if next_controls != controls {
                controls = next_controls;
                if let Ok(payload) = serde_json::to_string(&controls) {
                    if let Err(error) =
                        put_app_cache_batch(&app, &[(WATCH_NAMESPACE, CONTROLS_KEY, &payload)])
                    {
                        tracing::warn!("native window preferences could not be saved: {error}");
                    }
                }
            }
            let _ = request.reply.send(result);
            let mut queue = OPEN_QUEUE
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            let Some(next) = queue.pending.take() else {
                queue.active = None;
                break;
            };
            request = next;
            let (session, interrupt) = iluha_player_ui::WindowSession::new(geometry);
            window = session;
            queue.active = Some(interrupt);
        }
    }

    pub(super) fn playback_settings(
        app: &tauri::AppHandle,
        startup: &super::NativeStartup,
    ) -> Result<PlaybackSettings, String> {
        let saved = app_db::read_cached_payload(app, WATCH_NAMESPACE, SETTINGS_KEY)?
            .map(|value| serde_json::from_str::<PlaybackSettings>(&value))
            .transpose()
            .map_err(|error| error.to_string())?;
        let mut settings = saved.unwrap_or_else(|| {
            let defaults = PlaybackSettings::default();
            PlaybackSettings {
                volume: startup
                    .volume
                    .filter(|value| value.is_finite())
                    .map_or(defaults.volume, |value| value.clamp(0.0, 100.0)),
                ..defaults
            }
        });
        if let Some(decoder) = &startup.decoder {
            settings.decoder = if decoder == "no" {
                iluha_native_player::Decoder::Software
            } else {
                iluha_native_player::Decoder::D3d11va
            };
        }
        settings.exact_seek = startup.exact_seek.unwrap_or(settings.exact_seek);
        settings.validate().map_err(str::to_owned)
    }

    pub(super) fn runtime_dll(app: &tauri::AppHandle) -> Result<PathBuf, String> {
        let resources = app
            .path()
            .resource_dir()
            .map_err(|error| error.to_string())?
            .canonicalize()
            .map_err(|error| error.to_string())?;
        let dll = resources
            .join("lib/native-player/libmpv-native-2.dll")
            .canonicalize()
            .map_err(|error| format!("DLL нативного плеера недоступна: {error}"))?;
        if !dll.is_file() {
            return Err("DLL нативного плеера не является файлом".to_owned());
        }
        if !dll.starts_with(&resources) {
            return Err("DLL нативного плеера находится вне ресурсов приложения".to_owned());
        }
        Ok(dll)
    }

    #[derive(Clone)]
    struct ReleaseKeys {
        episode_key: String,
        timeline_key: Option<String>,
        tracks: String,
        timeline: Option<String>,
    }

    impl ReleaseKeys {
        fn new(release: LocalRelease) -> Result<Self, String> {
            let checked = |key: &str| {
                !key.is_empty()
                    && key.len() <= 128
                    && key.trim() == key
                    && !key.chars().any(char::is_control)
            };
            if !checked(&release.episode_key)
                || release
                    .timeline_key
                    .as_deref()
                    .is_some_and(|key| !checked(key))
            {
                return Err("Некорректный идентификатор эпизода или таймлайна".to_owned());
            }
            let episode = release.episode_key;
            let timeline_key = release.timeline_key;
            Ok(Self {
                tracks: format!("{EPISODE_TRACKS_PREFIX}{episode}"),
                timeline: timeline_key.as_ref().map(|timeline| {
                    format!("{TIMELINE_PREFIX}{}:{episode}:{timeline}", episode.len())
                }),
                episode_key: episode,
                timeline_key,
            })
        }
    }

    #[derive(Clone, Default, Serialize, Deserialize)]
    struct EpisodeTracks {
        audio: Option<TrackPreference>,
        subtitles: Option<TrackPreference>,
    }

    fn update_preference(
        preference: &mut Option<TrackPreference>,
        selected: Option<TrackSelection>,
        identity: Option<&TrackIdentity>,
        changed: bool,
    ) {
        if selected.is_none() || (preference.is_some() && !changed) {
            return;
        }
        *preference = match selected {
            Some(TrackSelection::Off) => Some(TrackPreference::Off),
            Some(TrackSelection::Automatic) => Some(TrackPreference::Automatic),
            _ => identity.cloned().map(TrackPreference::Match),
        };
    }

    #[derive(Clone)]
    struct SavePoint {
        state: PlaybackState,
        episode_tracks: EpisodeTracks,
    }

    #[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
    struct FileStamp {
        bytes: u64,
        modified: SystemTime,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        identity: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rename_key: Option<String>,
    }

    impl FileStamp {
        fn from_path(path: &Path) -> Result<Self, String> {
            let file = std::fs::File::open(path).map_err(|error| error.to_string())?;
            Self::from_file(path, &file)
        }

        fn from_file(path: &Path, file: &std::fs::File) -> Result<Self, String> {
            let metadata = file.metadata().map_err(|error| error.to_string())?;
            let keys = super::identity::cut_keys(path, file);
            if !metadata.is_file() {
                return Err("Для воспроизведения нужен локальный файл".to_owned());
            }
            Ok(Self {
                bytes: metadata.len(),
                modified: metadata.modified().map_err(|error| error.to_string())?,
                identity: keys.as_ref().map(|(_, timeline, _)| timeline.clone()),
                rename_key: keys.map(|(_, _, rename)| rename),
            })
        }

        fn matches(&self, current: &Self) -> bool {
            self.bytes == current.bytes
                && self.modified == current.modified
                && self
                    .identity
                    .as_ref()
                    .is_none_or(|id| current.identity.as_ref() == Some(id))
        }

        fn matches_rename(&self, current: &Self) -> bool {
            self.rename_key.is_some()
                && self.rename_key == current.rename_key
                && self.bytes == current.bytes
                && self.modified == current.modified
        }
    }

    #[derive(Serialize, Deserialize)]
    struct SavedTracks {
        file: FileStamp,
        audio: Option<SavedTrack>,
        subtitles: Option<SavedTrack>,
    }

    #[derive(Serialize, Deserialize)]
    #[serde(untagged)]
    enum SavedTrack {
        Sidecar {
            relative_path: PathBuf,
            stream: usize,
        },
        Embedded(TrackSelection),
    }

    impl SavedTrack {
        fn from_selection(
            selection: TrackSelection,
            root: &Path,
            files: &[String],
        ) -> Option<Self> {
            match selection {
                TrackSelection::External(track) => Some(Self::Sidecar {
                    relative_path: Path::new(files.get(track.file)?)
                        .strip_prefix(root)
                        .ok()?
                        .into(),
                    stream: track.stream,
                }),
                selection => Some(Self::Embedded(selection)),
            }
        }

        fn selection(self, root: &Path, files: &[String]) -> Option<TrackSelection> {
            match self {
                Self::Sidecar {
                    relative_path,
                    stream,
                } => {
                    let file = files.iter().position(|file| {
                        Path::new(file)
                            .strip_prefix(root)
                            .is_ok_and(|path| path == relative_path)
                    })?;
                    Some(TrackSelection::External(ExternalTrack { file, stream }))
                }
                Self::Embedded(TrackSelection::External(_)) => None,
                Self::Embedded(selection) => Some(selection),
            }
        }
    }

    #[derive(Deserialize)]
    struct SettingsDefaults {
        #[serde(rename = "DEFAULT_SETTINGS")]
        settings: SidecarOptions,
    }

    fn scan_sidecars(media: &Path, options: &SidecarOptions) -> Result<LocalSidecars, String> {
        let mut sidecars = LocalSidecars::default();
        if !options.auto_load_sidecar_tracks {
            return Ok(sidecars);
        }
        let mut matcher = iluha_native_player::media::SidecarMatcher::new(media);
        for track in crate::find_sidecar_tracks(
            media,
            &options.audio_extensions,
            &options.subtitle_extensions,
            options.sidecar_scan_subfolders,
        )? {
            if !matcher.matches(Path::new(&track.path)) {
                continue;
            }
            match track.kind.as_str() {
                "audio" => sidecars.audio.push(track.path),
                "sub" => sidecars.subtitles.push(track.path),
                _ => {}
            }
        }
        Ok(sidecars)
    }

    #[derive(Clone)]
    struct Store {
        app: tauri::AppHandle,
        media: PathBuf,
        file: Arc<std::fs::File>,
        sidecars: Arc<LocalSidecars>,
        watch_key: String,
        track_key: String,
        stamp: FileStamp,
        release: Option<ReleaseKeys>,
        explicit_release: bool,
        timeline: Option<TimelinePosition>,
    }

    impl Store {
        fn follow_payload_move(&mut self, moves: &torrent_queue::Moves) -> Result<(), String> {
            let moves = moves
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner)
                .clone();
            let payload = torrent_queue::moved_path(&moves, &self.media);
            let target = match &payload {
                Some(target) => target.clone(),
                None => {
                    let Some(path) = super::identity::open_path(&self.file) else {
                        return Ok(());
                    };
                    if path == self.media {
                        return Ok(());
                    }
                    torrent_queue::regular_path(&path)
                }
            };
            let Ok(media) = target.canonicalize() else {
                return Ok(());
            };
            if media == self.media {
                return Ok(());
            }
            let file = Arc::new(std::fs::File::open(&media).map_err(|error| error.to_string())?);
            let stamp = FileStamp::from_file(&media, &file)?;
            if stamp.bytes != self.stamp.bytes
                || (payload.is_none() && !self.stamp.matches_rename(&stamp))
            {
                return Err("Файл изменился при переносе".into());
            }
            let key = target.to_str().ok_or("Путь к файлу должен быть в UTF-8")?;
            let mut sidecars = self.sidecars.as_ref().clone();
            for path in sidecars
                .audio
                .iter_mut()
                .chain(sidecars.subtitles.iter_mut())
            {
                let source = Path::new(path);
                let target = torrent_queue::moved_path(&moves, source).or_else(|| {
                    if payload.is_some() || source.is_file() {
                        return None;
                    }
                    let relative = source.strip_prefix(self.media.parent()?).ok()?;
                    Some(media.parent()?.join(relative))
                });
                if let Some(target) = target {
                    if let Ok(target) = target.canonicalize() {
                        *path = target.to_string_lossy().into_owned();
                    }
                }
            }
            if payload.is_some() && !self.explicit_release {
                self.release = super::identity::local_release(&target, stamp.identity.clone())
                    .map(ReleaseKeys::new)
                    .transpose()?;
                self.timeline = None;
            }
            self.media = media;
            self.file = file;
            self.stamp = stamp;
            self.sidecars = Arc::new(sidecars);
            self.watch_key = watch::watch_key(key);
            self.track_key = format!("{TRACKS_PREFIX}{key}");
            Ok(())
        }

        fn read<T: serde::de::DeserializeOwned>(&self, key: &str) -> Result<Option<T>, String> {
            app_db::read_cached_payload(&self.app, WATCH_NAMESPACE, key)?
                .map(|payload| serde_json::from_str(&payload).map_err(|error| error.to_string()))
                .transpose()
        }

        fn resume(&self) -> Result<Option<PlaybackState>, String> {
            let mut watch = self.read::<WatchState>(&self.watch_key)?;
            let mut tracks = self.read::<SavedTracks>(&self.track_key)?;
            if let Some(key) = &self.stamp.rename_key {
                let checkpoint = self.read::<WatchState>(&format!("native-file-watch:v1:{key}"))?;
                let valid_path = tracks
                    .as_ref()
                    .is_some_and(|saved| saved.file.matches(&self.stamp));
                if checkpoint.as_ref().is_some_and(|point| {
                    !valid_path
                        || watch
                            .as_ref()
                            .is_none_or(|current| point.updated_at > current.updated_at)
                }) {
                    if let Some(mut saved) = self
                        .read::<SavedTracks>(&format!("native-file-tracks:v1:{key}"))?
                        .filter(|saved| saved.file.matches_rename(&self.stamp))
                    {
                        saved.file = self.stamp.clone();
                        watch = checkpoint;
                        tracks = Some(saved);
                    }
                }
            }
            // A legacy path-only row cannot establish the exact file for an identified release.
            if tracks
                .as_ref()
                .is_some_and(|tracks| !tracks.file.matches(&self.stamp))
                || (self.release.is_some() && tracks.is_none())
            {
                return Ok(None);
            }
            if watch.is_none() && tracks.is_none() {
                return Ok(None);
            }
            let position = watch.as_ref().and_then(|watch| {
                (watch.position.is_finite()
                    && watch.position >= 0.0
                    && watch.position < watch.duration)
                    .then(|| PositionSample {
                        seconds: watch.position,
                        observed_at: Instant::now(),
                    })
            });
            let root = self
                .media
                .parent()
                .ok_or("У файла нет родительской папки")?;
            let (audio, subtitles) = tracks
                .map(|tracks| {
                    (
                        tracks
                            .audio
                            .and_then(|track| track.selection(root, &self.sidecars.audio)),
                        tracks
                            .subtitles
                            .and_then(|track| track.selection(root, &self.sidecars.subtitles)),
                    )
                })
                .unwrap_or_default();
            Ok(Some(PlaybackState {
                position,
                audio_delay: watch.as_ref().and_then(|watch| watch.audio_delay),
                subtitle_delay: watch.as_ref().and_then(|watch| watch.sub_delay),
                audio,
                subtitles,
                ..PlaybackState::default()
            }))
        }

        fn save(&self, point: SavePoint, base: PlaybackSettings) -> Result<(), String> {
            let state = point.state;
            let settings = PlaybackSettings {
                volume: state.volume.unwrap_or(base.volume).clamp(0.0, 100.0),
                muted: state.muted.unwrap_or(base.muted),
                speed: state.speed.unwrap_or(base.speed).clamp(0.25, 4.0),
                ..base
            };
            let settings = serde_json::to_string(&settings).map_err(|error| error.to_string())?;
            let mut rows = vec![(WATCH_NAMESPACE, SETTINGS_KEY, settings.as_str())];
            let watch;
            let tracks;
            let episode_tracks;
            let rename_watch;
            let rename_tracks;
            if let (Some(position), Some(duration)) = (state.position, state.duration_seconds) {
                let current = FileStamp::from_file(&self.media, &self.file)?;
                let valid_revision = if self.stamp.rename_key.is_some() {
                    self.stamp.matches_rename(&current)
                } else {
                    self.stamp.matches(&current)
                };
                if !valid_revision {
                    return Err("Файл изменился во время воспроизведения".to_owned());
                }
                let path_matches = FileStamp::from_path(&self.media)
                    .is_ok_and(|at_path| current.matches(&at_path));
                watch = serde_json::to_string(&WatchState {
                    position: position.seconds,
                    duration,
                    audio_delay: state.audio_delay,
                    sub_delay: state.subtitle_delay,
                    updated_at: app_db::now_seconds(),
                })
                .map_err(|error| error.to_string())?;
                let root = self
                    .media
                    .parent()
                    .ok_or("У файла нет родительской папки")?;
                let persistable = |selection: Option<TrackSelection>, kind| {
                    selection.filter(|track| {
                        let TrackSelection::Id(id) = *track else {
                            return true;
                        };
                        !state.media_info.as_ref().is_some_and(|info| {
                            info.tracks
                                .iter()
                                .any(|entry| entry.kind == kind && entry.id == id && entry.external)
                        })
                    })
                };
                tracks = serde_json::to_string(&SavedTracks {
                    file: current,
                    audio: persistable(state.audio, iluha_native_player::ui_host::TrackKind::Audio)
                        .and_then(|track| {
                            SavedTrack::from_selection(track, root, &self.sidecars.audio)
                        }),
                    subtitles: persistable(
                        state.subtitles,
                        iluha_native_player::ui_host::TrackKind::Sub,
                    )
                    .and_then(|track| {
                        SavedTrack::from_selection(track, root, &self.sidecars.subtitles)
                    }),
                })
                .map_err(|error| error.to_string())?;
                if let Some(key) = &self.stamp.rename_key {
                    rename_watch = format!("native-file-watch:v1:{key}");
                    rename_tracks = format!("native-file-tracks:v1:{key}");
                    rows.push((WATCH_NAMESPACE, &rename_watch, &watch));
                    rows.push((WATCH_NAMESPACE, &rename_tracks, &tracks));
                }
                if path_matches
                    && self.watch_key.len() <= app_db::cache::MAX_CACHE_KEY_BYTES
                    && self.track_key.len() <= app_db::cache::MAX_CACHE_KEY_BYTES
                {
                    rows.push((WATCH_NAMESPACE, &self.watch_key, &watch));
                    rows.push((WATCH_NAMESPACE, &self.track_key, &tracks));
                }
                if let Some(release) = self.release.as_ref().filter(|_| path_matches) {
                    episode_tracks = serde_json::to_string(&point.episode_tracks)
                        .map_err(|error| error.to_string())?;
                    rows.push((WATCH_NAMESPACE, &release.tracks, &episode_tracks));
                    if let Some(timeline) = release.timeline.as_ref().filter(|_| {
                        self.timeline
                            .is_none_or(|previous| (previous.duration - duration).abs() <= 0.05)
                    }) {
                        rows.push((WATCH_NAMESPACE, timeline, &watch));
                    }
                }
            }
            put_app_cache_batch(&self.app, &rows)
        }
    }

    pub(super) fn open(
        app: tauri::AppHandle,
        path: &str,
        queue: Option<Vec<String>>,
        torrent: Option<(NativeTorrent, Arc<crate::torrent::TorrentManager>)>,
        overrides: Option<serde_json::Value>,
        release: Option<LocalRelease>,
        appearance: Option<NativeAppearance>,
        window: iluha_player_ui::WindowSession,
    ) -> Result<(), String> {
        let path = Path::new(path);
        if !path.is_absolute() {
            return Err("Для воспроизведения нужен абсолютный путь".to_owned());
        }
        let is_folder_queue = queue.is_some() && torrent.is_none();
        let appearance = appearance.unwrap_or(NativeAppearance {
            pause_on_video_click: true,
            video_extensions: Vec::new(),
            sidecars: None,
            section_detection: SectionMode::Off,
            section_filter: SectionFilterMode::On,
            eof_mode: None,
            startup: super::NativeStartup::default(),
            legacy_files: Vec::new(),
            parse_titles_player: false,
            chapter_offset: 0,
            auto_hide: false,
            loupe_enabled: None,
            smtc_enabled: true,
            shortcuts: None,
        });
        let extensions = torrent_queue::extensions(&appearance.video_extensions, path);
        let torrent_files = torrent
            .as_ref()
            .map(|(torrent, manager)| {
                manager
                    .player_queue_files(torrent.id, &torrent.info_hash, &extensions)
                    .map_err(|error| error.to_string())
            })
            .transpose()?;
        let mut files: Vec<_> = queue
            .unwrap_or_default()
            .into_iter()
            .map(PathBuf::from)
            .collect();
        if let Some(torrent_files) = &torrent_files {
            files.extend(torrent_files.values().cloned());
        }
        let mut seen = HashSet::new();
        files.retain(|file| seen.insert(file.clone()));
        let playlist = super::playlist::read(path)?;
        let index = if let Some(playlist) = playlist {
            files = playlist;
            0
        } else if let Some(index) = files
            .iter()
            .position(|file| torrent_queue::same_path(file, path))
        {
            index
        } else if torrent.is_some() {
            files.push(path.to_owned());
            files.len() - 1
        } else {
            files.clear();
            files.push(path.to_owned());
            0
        };
        if files
            .iter()
            .any(|file| !file.is_absolute() && super::playlist::http_url(file).is_none())
        {
            return Err("Для очереди нужны абсолютные пути".into());
        }
        let dll = runtime_dll(&app)?;
        let sidecars = match appearance.sidecars {
            Some(options) => options,
            None => {
                serde_json::from_str::<SettingsDefaults>(include_str!(
                    "../../../src/config/settings/settings.defaults.data.json"
                ))
                .map_err(|error| error.to_string())?
                .settings
            }
        };
        let (watch, folder_updates) = if let Some(parent) = path
            .parent()
            .filter(|_| is_folder_queue && !super::playlist::is_playlist(path))
        {
            let (watch, updates) = super::folder_queue::subscribe(
                &app,
                parent.to_owned(),
                files.clone(),
                extensions.clone(),
            );
            (Some(watch), Some(updates))
        } else {
            (None, None)
        };
        let (torrent_watch, torrent_updates) = match (torrent, torrent_files) {
            (Some((torrent, manager)), Some(files)) => {
                let (watch, updates) =
                    torrent_queue::subscribe(&app, torrent, manager, extensions.clone(), files);
                (Some(watch), Some(updates))
            }
            _ => (None, None),
        };
        let moves = torrent_queue::track_moves(&app);
        let dialog_app = app.clone();
        let card_app = app.clone();
        let audio_extensions = sidecars.audio_extensions.clone();
        let subtitle_extensions = sidecars.subtitle_extensions.clone();
        let labels = iluha_native_player::media::queue_labels(&files[index..=index]);
        let services = iluha_player_ui::QueueServices {
            labels,
            describe: Arc::new(iluha_native_player::media::queue_labels),
            classify_drop: Arc::new(move |path| {
                let extension = path.extension()?.to_str()?;
                let matches = |extensions: &[String]| {
                    extensions.iter().any(|value| {
                        value
                            .trim_start_matches('.')
                            .eq_ignore_ascii_case(extension)
                    })
                };
                if matches(&extensions) {
                    Some(iluha_player_ui::DropMedia::Video)
                } else if matches(&audio_extensions) {
                    Some(iluha_player_ui::DropMedia::Audio)
                } else if matches(&subtitle_extensions) {
                    Some(iluha_player_ui::DropMedia::Subtitle)
                } else {
                    None
                }
            }),
            updates: torrent_updates.or(folder_updates),
            pick_files: Arc::new(move |directory| {
                let mut dialog = dialog_app.dialog().file().set_title("Добавить файлы");
                if !directory.as_os_str().is_empty() {
                    dialog = dialog.set_directory(directory);
                }
                if !appearance.video_extensions.is_empty() {
                    let extensions: Vec<_> = appearance
                        .video_extensions
                        .iter()
                        .map(String::as_str)
                        .collect();
                    dialog = dialog.add_filter("Видео", &extensions);
                }
                dialog
                    .blocking_pick_files()
                    .unwrap_or_default()
                    .into_iter()
                    .filter_map(|file| file.into_path().ok())
                    .filter(|file| file.is_absolute() && file.is_file())
                    .collect()
            }),
            card: Arc::new(move |path| {
                if !path.is_absolute() {
                    return None;
                }
                let card = tauri::async_runtime::block_on(crate::video::get_video_card(
                    card_app.clone(),
                    path.to_str()?.to_owned(),
                ))
                .ok()?;
                Some(iluha_player_ui::QueueCard {
                    image: card.path.into(),
                    duration: card.duration,
                })
            }),
        };
        let mut host = Host {
            presence: crate::discord::NativePlayerPresence::new(
                app.clone(),
                appearance.parse_titles_player,
            ),
            app,
            overrides,
            initial_path: files[index].clone(),
            initial_release: release,
            sidecars,
            section_detection: appearance.section_detection,
            section_filter: appearance.section_filter,
            active: None,
            http: None,
            startup: appearance.startup,
            legacy_files: appearance.legacy_files.into_iter().take(200).collect(),
            moves: moves.paths.clone(),
        };
        let result = iluha_player_ui::play_local_queue(
            dll,
            files,
            index,
            iluha_player_ui::Appearance {
                pause_on_video_click: appearance.pause_on_video_click,
                eof: appearance
                    .eof_mode
                    .as_deref()
                    .and_then(iluha_player_ui::EndAction::from_setting)
                    .or(Some(iluha_player_ui::EndAction::None)),
                window_session: Some(window),
                always_on_top: host.startup.always_on_top,
                output: host.startup.output.clone(),
                chapter_offset: appearance.chapter_offset,
                auto_hide: appearance.auto_hide,
                loupe_enabled: appearance.loupe_enabled.unwrap_or(true),
                shortcuts: appearance.shortcuts,
                smtc_enabled: appearance.smtc_enabled,
            },
            services,
            &mut host,
        );
        host.presence.close();
        drop((watch, torrent_watch, moves));
        result
    }

    struct Host {
        presence: crate::discord::NativePlayerPresence,
        app: tauri::AppHandle,
        overrides: Option<serde_json::Value>,
        initial_path: PathBuf,
        initial_release: Option<LocalRelease>,
        sidecars: SidecarOptions,
        section_detection: SectionMode,
        section_filter: SectionFilterMode,
        active: Option<ActiveEpisode>,
        http: Option<ActiveHttp>,
        startup: super::NativeStartup,
        legacy_files: Vec<super::LegacyFilePreferences>,
        moves: torrent_queue::Moves,
    }

    struct ActiveHttp {
        media: iluha_native_player::presence::PresenceMedia,
        progress: super::stream_progress::StreamProgress,
        observe: Box<dyn Fn(&PlaybackState)>,
    }

    struct ActiveEpisode {
        presence_media: iluha_native_player::presence::PresenceMedia,
        store: Store,
        settings: PlaybackSettings,
        episode_tracks: EpisodeTracks,
        latest: Option<SavePoint>,
        next_save: Instant,
        send: mpsc::SyncSender<SavePoint>,
        saver: std::thread::JoinHandle<()>,
    }

    impl iluha_player_ui::QueueHost for Host {
        fn prepare(&mut self, path: &Path) -> Result<iluha_player_ui::EpisodePlayback, String> {
            self.finish().inspect_err(|_| self.presence.close())?;
            if let Some(url) = super::playlist::http_url(path) {
                let ca_file = crate::player::network::native_ca_file(&self.app)?;
                let settings = playback_settings(&self.app, &self.startup)?;
                let key = super::stream_host::http_watch_key(&url);
                let resume = super::stream_host::http_resume(&self.app, &key);
                let progress = super::stream_progress::StreamProgress::new(
                    self.app.clone(),
                    key,
                    None,
                    settings,
                )?;
                let observe = Box::new(progress.observer());
                self.http = Some(ActiveHttp {
                    media: iluha_native_player::presence::PresenceMedia::Stream {
                        title: url.host_str().unwrap_or_default().into(),
                        episode_number: None,
                        episode_title: String::new(),
                        anilist_id: None,
                    },
                    progress,
                    observe,
                });
                return Ok(iluha_player_ui::EpisodePlayback {
                    http: Some((ca_file, iluha_native_player::HttpOptions::default())),
                    settings,
                    resume: Some(resume),
                    sections: None,
                    release: None,
                    sidecars: None,
                    observe: None,
                });
            }
            let started = Instant::now();
            let initial = self
                .moves
                .lock()
                .ok()
                .and_then(|moves| torrent_queue::moved_path(&moves, &self.initial_path))
                .unwrap_or_else(|| self.initial_path.clone());
            let release = self
                .initial_release
                .clone()
                .filter(|_| torrent_queue::same_path(path, &initial));
            let overrides = self.overrides.take();
            let legacy = self
                .legacy_files
                .iter()
                .find(|legacy| torrent_queue::same_path(&legacy.path, path));
            let (episode, mut playback) = prepare_episode(
                self.app.clone(),
                path,
                overrides,
                &self.startup,
                legacy,
                release,
                &self.sidecars,
                self.moves.clone(),
            )
            .inspect_err(|_| self.presence.close())?;
            if self.section_detection != SectionMode::Off {
                let release = episode.store.release.as_ref();
                let episode_key = release.map(|release| release.episode_key.clone());
                let timeline_key = release.and_then(|release| release.timeline_key.clone());
                playback.sections = episode.store.stamp.identity.as_ref().map(|key| {
                    super::sections::analysis(
                        self.app.clone(),
                        key.clone(),
                        episode_key,
                        timeline_key,
                        self.section_detection,
                        self.section_filter,
                    )
                });
            }
            self.active = Some(episode);
            tracing::debug!(
                ms = started.elapsed().as_secs_f64() * 1000.0,
                "native episode prepared"
            );
            Ok(playback)
        }

        fn observe(&mut self, state: PlaybackState) {
            if let Some(http) = &self.http {
                self.presence.observe(&http.media, &state);
                (http.observe)(&state);
            }
            if let Some(episode) = &mut self.active {
                self.presence.observe(&episode.presence_media, &state);
                if state.phase == iluha_native_player::PlaybackPhase::Ready
                    && state.position.is_some()
                    && state.duration_seconds.is_some()
                {
                    episode.observe(state);
                }
            }
        }

        fn finish(&mut self) -> Result<(), String> {
            if let Some(http) = self.http.take() {
                drop(http.observe);
                http.progress.finish()?;
            }
            if let Some(episode) = self.active.take() {
                let started = Instant::now();
                episode.finish(&self.moves)?;
                tracing::debug!(
                    ms = started.elapsed().as_secs_f64() * 1000.0,
                    "native episode saved"
                );
            }
            Ok(())
        }
    }

    fn prepare_episode(
        app: tauri::AppHandle,
        path: &Path,
        overrides: Option<serde_json::Value>,
        startup: &super::NativeStartup,
        legacy_file: Option<&super::LegacyFilePreferences>,
        release: Option<LocalRelease>,
        sidecar_options: &SidecarOptions,
        moves: torrent_queue::Moves,
    ) -> Result<(ActiveEpisode, iluha_player_ui::EpisodePlayback), String> {
        let media = path.canonicalize().map_err(|error| error.to_string())?;
        let file = Arc::new(std::fs::File::open(&media).map_err(|error| error.to_string())?);
        let stamp = FileStamp::from_file(&media, &file)?;
        let key = path.to_str().ok_or("Путь к файлу должен быть в UTF-8")?;
        let explicit_release = release.is_some();
        let release = release
            .or_else(|| super::identity::local_release(path, stamp.identity.clone()))
            .map(ReleaseKeys::new)
            .transpose()?;
        let mut store = Store {
            app,
            stamp,
            sidecars: Arc::new(scan_sidecars(&media, sidecar_options)?),
            media,
            file,
            watch_key: watch::watch_key(key),
            track_key: format!("{TRACKS_PREFIX}{key}"),
            release,
            explicit_release,
            timeline: None,
        };
        let settings = match overrides {
            Some(settings) => serde_json::from_value::<PlaybackSettings>(settings)
                .map_err(|error| error.to_string())?,
            None => playback_settings(&store.app, startup)?,
        }
        .validate()?;
        let mut resume = store.resume()?;
        let mut episode_tracks = EpisodeTracks::default();
        let mut release = if let Some(release) = &store.release {
            episode_tracks = store
                .read::<EpisodeTracks>(&release.tracks)?
                .unwrap_or_default();
            if let Some(timeline) = &release.timeline {
                store.timeline =
                    store
                        .read::<WatchState>(timeline)?
                        .map(|watch| TimelinePosition {
                            seconds: watch.position,
                            duration: watch.duration,
                        });
            }
            Some(ReleaseResume {
                audio: episode_tracks
                    .audio
                    .clone()
                    .filter(|_| resume.as_ref().and_then(|state| state.audio).is_none()),
                subtitles: episode_tracks
                    .subtitles
                    .clone()
                    .filter(|_| resume.as_ref().and_then(|state| state.subtitles).is_none()),
                position: store
                    .timeline
                    .filter(|_| resume.as_ref().and_then(|state| state.position).is_none()),
            })
        } else {
            None
        };
        if let Some(legacy) = legacy_file {
            let has_watch = resume.is_some();
            let state = resume.get_or_insert_with(PlaybackState::default);
            if !has_watch {
                state.position = legacy
                    .position
                    .zip(legacy.duration)
                    .filter(|(position, duration)| {
                        position.is_finite()
                            && duration.is_finite()
                            && *position > 0.0
                            && position < duration
                    })
                    .map(|(seconds, _)| PositionSample {
                        seconds,
                        observed_at: Instant::now(),
                    });
            }
            let bounded_delay = |delay: f64| delay.is_finite() && delay.abs() <= 300.0;
            state.audio_delay = state
                .audio_delay
                .or_else(|| legacy.audio_delay.filter(|value| bounded_delay(*value)));
            state.subtitle_delay = state
                .subtitle_delay
                .or_else(|| legacy.subtitle_delay.filter(|value| bounded_delay(*value)));
            let preferences = release.get_or_insert(ReleaseResume {
                audio: None,
                subtitles: None,
                position: None,
            });
            let legacy_key = |key: Option<&String>| {
                key.filter(|value| {
                    !value.is_empty() && value.len() <= 1024 && !value.chars().any(char::is_control)
                })
                .cloned()
                .map(TrackPreference::LegacyKey)
            };
            if state.audio.is_none() && preferences.audio.is_none() {
                preferences.audio = legacy_key(legacy.audio_key.as_ref());
                if preferences.audio.is_none() {
                    state.audio = legacy.audio_id.filter(|id| *id > 0).map(TrackSelection::Id);
                }
            }
            if state.subtitles.is_none() && preferences.subtitles.is_none() {
                preferences.subtitles = if legacy.subtitles_off {
                    Some(TrackPreference::Off)
                } else {
                    legacy_key(legacy.subtitle_key.as_ref())
                };
                if preferences.subtitles.is_none() {
                    state.subtitles = legacy
                        .subtitle_id
                        .filter(|id| *id > 0)
                        .map(TrackSelection::Id);
                }
            }
        }
        let (send, receive) = mpsc::sync_channel(1);
        let mut writer = store.clone();
        let saver = std::thread::Builder::new()
            .name("native-player-save".into())
            .spawn(move || {
                while let Ok(state) = receive.recv() {
                    if let Err(error) = writer
                        .follow_payload_move(&moves)
                        .and_then(|()| writer.save(state, settings))
                    {
                        tracing::warn!("native player progress could not be saved: {error}");
                    }
                }
            })
            .map_err(|error| error.to_string())?;

        let sidecars = Some(store.sidecars.as_ref().clone());
        Ok((
            ActiveEpisode {
                presence_media: iluha_native_player::presence::PresenceMedia::Local(
                    path.to_string_lossy().into_owned(),
                ),
                store,
                settings,
                episode_tracks,
                latest: None,
                next_save: Instant::now(),
                send,
                saver,
            },
            iluha_player_ui::EpisodePlayback {
                http: None,
                observe: None,
                sections: None,
                settings,
                resume,
                sidecars,
                release,
            },
        ))
    }

    impl ActiveEpisode {
        fn observe(&mut self, state: PlaybackState) {
            if self.latest.is_none() {
                tracing::debug!(position = ?state.position.map(|position| position.seconds),
                        volume = ?state.volume, muted = ?state.muted, audio = ?state.audio,
                        subtitles = ?state.subtitles, "native player ready");
            }
            if self.store.release.is_some() {
                let previous = self.latest.as_ref().map(|point| &point.state);
                update_preference(
                    &mut self.episode_tracks.audio,
                    state.audio,
                    state.audio_identity.as_deref(),
                    previous.is_some_and(|previous| previous.audio != state.audio),
                );
                update_preference(
                    &mut self.episode_tracks.subtitles,
                    state.subtitles,
                    state.subtitle_identity.as_deref(),
                    previous.is_some_and(|previous| previous.subtitles != state.subtitles),
                );
            }
            let checkpoint = self.latest.as_ref().is_some_and(|previous| {
                (previous.state.seeking && !state.seeking)
                    || (previous.state.paused != state.paused && state.paused == Some(true))
                    || previous.state.position.zip(state.position).is_some_and(
                        |(previous, current)| (previous.seconds - current.seconds).abs() >= 4.0,
                    )
            });
            let point = SavePoint {
                state,
                episode_tracks: self.episode_tracks.clone(),
            };
            if point.state.phase == iluha_native_player::PlaybackPhase::Ready
                && !point.state.seeking
                && point.state.position.is_some()
                && point.state.duration_seconds.is_some()
                && (checkpoint || Instant::now() >= self.next_save)
                && self.send.try_send(point.clone()).is_ok()
            {
                self.next_save = Instant::now() + SAVE_INTERVAL;
            }
            self.latest = Some(point);
        }

        fn finish(mut self, moves: &torrent_queue::Moves) -> Result<(), String> {
            drop(self.send);
            self.saver
                .join()
                .map_err(|_| "Не удалось завершить сохранение прогресса")?;
            if let Some(state) = self.latest {
                self.store.follow_payload_move(moves)?;
                self.store.save(state, self.settings)?;
            }
            Ok(())
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn rename_checkpoint_follows_the_open_file_and_rejects_reuse_of_its_path() {
            let directory = tempfile::tempdir().unwrap();
            let original = directory.path().join("original.mkv");
            let renamed = directory.path().join("renamed.mkv");
            std::fs::write(&original, b"same length").unwrap();
            let original = original.canonicalize().unwrap();
            let file = std::fs::File::open(&original).unwrap();
            let stamp = FileStamp::from_file(&original, &file).unwrap();
            std::fs::rename(&original, &renamed).unwrap();
            let renamed = renamed.canonicalize().unwrap();
            let target = super::super::identity::open_path(&file).unwrap();
            assert!(torrent_queue::same_path(&target, &renamed));
            assert!(stamp.matches_rename(&FileStamp::from_path(&renamed).unwrap()));

            std::fs::write(&original, b"other bytes").unwrap();
            let replacement = FileStamp::from_path(&original).unwrap();
            assert_eq!(replacement.bytes, stamp.bytes);
            assert!(!stamp.matches_rename(&replacement));
        }
    }
}
