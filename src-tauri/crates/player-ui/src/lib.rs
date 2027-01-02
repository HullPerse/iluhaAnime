#![cfg(windows)]

mod icons;
mod theme {
    include!(concat!(env!("OUT_DIR"), "/player_theme.rs"));
}
mod ui;
mod video;

use gpui::{
    App, AppContext, Bounds, BoundsExt, QuitMode, WindowBounds, WindowOptions, WindowingRequest,
    point, px, size,
};
use iluha_native_player::{
    HlsOptions, LocalPlayback, LocalSidecars, PlaybackPhase, PlaybackSettings, PlaybackState,
    ReleaseResume, smtc::SmtcMedia, ui_host::Engine,
};
use std::{
    cell::RefCell,
    error::Error,
    path::{Path, PathBuf},
    rc::Rc,
    sync::{Arc, Mutex, mpsc},
    thread,
    time::Instant,
};

pub use ui::{EndAction, Shortcut};

pub type WindowGeometry = ([f32; 4], bool);

#[derive(Clone, Copy, Default, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct WindowControls {
    view: Option<ui::ViewMode>,
    eof: Option<EndAction>,
    always_on_top: Option<bool>,
    chapter_offset: Option<i8>,
    auto_hide: Option<bool>,
    timeline_images: Option<bool>,
    loudnorm: Option<bool>,
    fade_seconds: Option<u8>,
    profile: Option<iluha_native_player::PlaybackProfile>,
    stream_buffer: Option<iluha_native_player::StreamBuffer>,
}

#[derive(Clone)]
pub struct WindowSession {
    close: async_channel::Receiver<()>,
    geometry: Arc<Mutex<Option<WindowGeometry>>>,
    controls: Arc<Mutex<WindowControls>>,
}

pub struct WindowInterrupt(async_channel::Sender<()>);

impl WindowInterrupt {
    pub fn close(&self) {
        let _ = self.0.try_send(());
    }
}

impl WindowSession {
    pub fn new(geometry: Option<WindowGeometry>) -> (Self, WindowInterrupt) {
        let (send, close) = async_channel::bounded(1);
        (
            Self {
                close,
                geometry: Arc::new(Mutex::new(geometry)),
                controls: Arc::new(Mutex::new(WindowControls::default())),
            },
            WindowInterrupt(send),
        )
    }

    pub fn geometry(&self) -> Option<WindowGeometry> {
        *self
            .geometry
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    pub fn set_geometry(&self, geometry: Option<WindowGeometry>) {
        *self
            .geometry
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner) = geometry;
    }

    pub fn controls(&self) -> WindowControls {
        *self
            .controls
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    pub fn set_controls(&self, controls: WindowControls) {
        *self
            .controls
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner) = controls;
    }

    fn remember(&self, window: &gpui::Window) {
        let (bounds, maximized) = match window.window_bounds() {
            WindowBounds::Windowed(bounds) | WindowBounds::Fullscreen(bounds) => (bounds, false),
            WindowBounds::Maximized(bounds) => (bounds, true),
        };
        let values = [
            bounds.origin.x.into(),
            bounds.origin.y.into(),
            bounds.size.width.into(),
            bounds.size.height.into(),
        ];
        if values.iter().all(|value: &f32| value.is_finite())
            && values[2] >= 420.0
            && values[3] >= 240.0
        {
            *self
                .geometry
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner) = Some((values, maximized));
        }
    }
}

#[derive(Clone)]
pub struct Appearance {
    pub pause_on_video_click: bool,
    pub eof: Option<EndAction>,
    pub window_session: Option<WindowSession>,
    pub always_on_top: bool,
    pub output: iluha_native_player::OutputSettings,
    pub chapter_offset: i8,
    pub auto_hide: bool,
    pub loupe_enabled: bool,
    pub shortcuts: Option<Vec<Shortcut>>,
    pub smtc_enabled: bool,
}

impl Default for Appearance {
    fn default() -> Self {
        Self {
            pause_on_video_click: true,
            eof: None,
            window_session: None,
            always_on_top: false,
            output: iluha_native_player::OutputSettings::default(),
            chapter_offset: 0,
            auto_hide: false,
            loupe_enabled: true,
            shortcuts: None,
            smtc_enabled: true,
        }
    }
}

#[derive(Clone, Copy, Default)]
pub struct Trace {
    pub preview_disabled: bool,
    pub state: bool,
    pub startup: bool,
    pub serial_init: bool,
}

pub use iluha_native_player::sections::{
    ChapterMark, DetectedMark, ProviderMarker, SectionFilterMode, SectionIdentity, SectionKind,
    SectionMode,
};

#[derive(Clone, Copy)]
pub struct PlaybackSection {
    pub kind: SectionKind,
    pub start: f64,
    pub end: f64,
    pub confidence: f64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SectionAudio {
    Embedded {
        stream_index: usize,
        language: String,
        title: String,
    },
    External {
        path: PathBuf,
        stream_index: Option<usize>,
        language: String,
        title: String,
    },
}

pub struct SectionRequest {
    pub files: Vec<PathBuf>,
    pub current: usize,
    pub audio: SectionAudio,
    pub delay_millis: i64,
}

type SectionResults = async_channel::Receiver<Vec<PlaybackSection>>;
pub type DetectSections = Arc<
    dyn Fn(SectionRequest, tokio_util::sync::CancellationToken) -> SectionResults + Send + Sync,
>;

#[derive(Clone)]
pub struct SectionAnalysis {
    pub mode: SectionMode,
    pub filter: SectionFilterMode,
    pub identity: SectionIdentity,
    pub provider: Vec<ProviderMarker>,
    pub detect: DetectSections,
}

pub fn section_updates() -> (async_channel::Sender<Vec<PlaybackSection>>, SectionResults) {
    async_channel::bounded(1)
}

#[derive(Clone)]
pub struct EpisodePlayback {
    pub http: Option<(PathBuf, iluha_native_player::HttpOptions)>,
    pub sections: Option<SectionAnalysis>,
    pub settings: PlaybackSettings,
    pub resume: Option<PlaybackState>,
    pub sidecars: Option<LocalSidecars>,
    pub release: Option<ReleaseResume>,
    pub observe: Option<ObservePlayback>,
}

#[derive(Clone)]
pub struct HlsVariant {
    pub label: String,
    pub url: String,
    pub bitrate: Option<u64>,
    pub headers: Option<String>,
    pub localized: bool,
    pub provider_sections: Vec<iluha_native_player::sections::ProviderMarker>,
}

pub struct CatalogEpisodeOpen {
    pub playback: HlsPlayback,
    pub resume: PlaybackState,
    pub observe: ObservePlayback,
}

pub type ResolveCatalogEpisode = Arc<
    dyn Fn(
            usize,
            String,
            String,
            tokio_util::sync::CancellationToken,
        ) -> async_channel::Receiver<Result<CatalogEpisodeOpen, String>>
        + Send
        + Sync,
>;

pub fn catalog_episode_updates() -> (
    async_channel::Sender<Result<CatalogEpisodeOpen, String>>,
    async_channel::Receiver<Result<CatalogEpisodeOpen, String>>,
) {
    async_channel::bounded(1)
}

pub struct CatalogEpisodes {
    pub labels: Vec<String>,
    pub selected: usize,
    pub advance_on_eof: bool,
    pub repeat_on_eof: bool,
    pub prefetch: bool,
    pub resolve: ResolveCatalogEpisode,
}

pub struct HlsPlayback {
    pub title: String,
    pub renditions: HlsRenditions,
    pub voices: Option<CatalogVoices>,
    pub smtc: Option<SmtcMedia>,
}

pub struct HlsRenditions {
    pub voice_id: String,
    pub variants: Vec<HlsVariant>,
    pub selected: usize,
    pub options: HlsOptions,
    pub subtitles: Vec<SubtitleOption>,
    pub refresh: Option<RefreshRenditions>,
}

pub type RefreshRenditions = Arc<
    dyn Fn(
            String,
            tokio_util::sync::CancellationToken,
        ) -> async_channel::Receiver<Result<HlsRenditions, String>>
        + Send
        + Sync,
>;

pub fn rendition_updates() -> (
    async_channel::Sender<Result<HlsRenditions, String>>,
    async_channel::Receiver<Result<HlsRenditions, String>>,
) {
    async_channel::bounded(1)
}

#[derive(Clone)]
pub struct SubtitleOption {
    pub id: String,
    pub label: String,
    pub is_default: bool,
    pub load:
        Arc<dyn Fn() -> Result<Arc<iluha_native_player::ProviderSubtitle>, String> + Send + Sync>,
}

impl HlsRenditions {
    fn subtitle_index(&self, id: &str, language: &str) -> Option<usize> {
        self.subtitles
            .iter()
            .position(|track| track.id == id)
            .or_else(|| {
                if language.is_empty() {
                    return None;
                }
                let mut matching = self
                    .subtitles
                    .iter()
                    .enumerate()
                    .filter(|(_, track)| track.label.eq_ignore_ascii_case(language));
                let (index, _) = matching.next()?;
                matching.next().is_none().then_some(index)
            })
    }

    fn default_subtitle(&self) -> Option<usize> {
        self.subtitles
            .iter()
            .position(|track| track.is_default)
            .or_else(|| (!self.subtitles.is_empty()).then_some(0))
    }
}
pub type ResolveVoice = Arc<dyn Fn(usize, String) -> Result<HlsRenditions, String> + Send + Sync>;

pub struct CatalogVoices {
    pub names: Vec<String>,
    pub selected: Option<usize>,
    pub resolve: ResolveVoice,
}

pub trait QueueHost {
    fn prepare(&mut self, path: &Path) -> Result<EpisodePlayback, String>;
    fn observe(&mut self, state: PlaybackState);
    fn finish(&mut self) -> Result<(), String>;
}

pub struct QueueCard {
    pub image: PathBuf,
    pub duration: f64,
}

#[derive(Debug, PartialEq, Eq)]
pub enum QueueChange {
    Add(PathBuf),
    Rename { from: PathBuf, to: PathBuf },
    Remove(PathBuf),
}

pub type QueueUpdates = async_channel::Receiver<Vec<QueueChange>>;

pub fn queue_updates() -> (async_channel::Sender<Vec<QueueChange>>, QueueUpdates) {
    async_channel::bounded(1)
}

type QueueLabels = std::collections::HashMap<PathBuf, String>;
type DescribeQueue = Arc<dyn Fn(&[PathBuf]) -> QueueLabels + Send + Sync>;
type ClassifyDrop = Arc<dyn Fn(&Path) -> Option<DropMedia> + Send + Sync>;

pub enum DropMedia {
    Video,
    Audio,
    Subtitle,
}

pub struct QueueServices {
    pub labels: QueueLabels,
    pub describe: DescribeQueue,
    pub pick_files: Arc<dyn Fn(PathBuf) -> Vec<PathBuf> + Send + Sync>,
    pub classify_drop: ClassifyDrop,
    pub card: Arc<dyn Fn(PathBuf) -> Option<QueueCard> + Send + Sync>,
    pub updates: Option<QueueUpdates>,
}

enum HostEvent {
    State,
    Select(
        Option<PathBuf>,
        mpsc::Sender<Result<Option<EpisodePlayback>, String>>,
    ),
}

pub fn play_local_queue(
    dll: PathBuf,
    files: Vec<PathBuf>,
    index: usize,
    appearance: Appearance,
    services: QueueServices,
    host: &mut impl QueueHost,
) -> Result<(), String> {
    let first = host.prepare(files.get(index).ok_or("В очереди нет выбранного файла")?)?;
    let (notify, updates) = mpsc::channel();
    let latest = Arc::new(Mutex::new(None));
    let published = Arc::clone(&latest);
    let flush = |host: &mut dyn QueueHost| {
        let state = latest
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .take();
        if let Some(state) = state {
            host.observe(state);
        }
    };
    thread::scope(|scope| {
        let player = thread::Builder::new()
            .name("native-player-ui".into())
            .spawn_scoped(scope, move || {
                let open = notify.clone();
                run_window(
                    &dll,
                    Source::Local {
                        files,
                        index,
                        host: Some((
                            services,
                            Arc::new(move |path| {
                                let (reply, result) = mpsc::channel();
                                open.send(HostEvent::Select(path, reply))
                                    .map_err(|error| error.to_string())?;
                                result.recv().map_err(|error| error.to_string())?
                            }),
                        )),
                    },
                    first,
                    appearance,
                    Trace::default(),
                    Arc::new(move |state| {
                        if !matches!(state.phase, PlaybackPhase::Failed | PlaybackPhase::Closed)
                            && (state.phase != PlaybackPhase::Ready || state.seeking)
                        {
                            return;
                        }
                        let was_empty = published
                            .lock()
                            .unwrap_or_else(std::sync::PoisonError::into_inner)
                            .replace(state)
                            .is_none();
                        if was_empty {
                            let _ = notify.send(HostEvent::State);
                        }
                    }),
                )
            })
            .map_err(|error| error.to_string())?;
        while let Ok(event) = updates.recv() {
            flush(host);
            if let HostEvent::Select(path, reply) = event {
                let result = match path {
                    Some(path) => host.prepare(&path).map(Some),
                    None => host.finish().map(|()| None),
                };
                let _ = reply.send(result);
            }
        }
        flush(host);
        let saved = host.finish();
        let playback = player
            .join()
            .map_err(|_| "Поток нативного плеера завершился с ошибкой".to_owned())?;
        playback.and(saved)
    })
}

pub fn run(
    dll: &Path,
    file: &Path,
    options: LocalPlayback<'_>,
    appearance: Appearance,
    trace: Trace,
    observer: impl Fn(PlaybackState) + Send + Sync + 'static,
) -> Result<(), String> {
    run_window(
        dll,
        Source::Local {
            files: vec![file.to_owned()],
            index: 0,
            host: None,
        },
        EpisodePlayback {
            http: None,
            observe: None,
            sections: None,
            settings: options.settings,
            resume: options.resume,
            sidecars: options.sidecars.cloned(),
            release: options.release,
        },
        appearance,
        trace,
        Arc::new(observer),
    )
}

type PrepareEpisode =
    Arc<dyn Fn(Option<PathBuf>) -> Result<Option<EpisodePlayback>, String> + Send + Sync>;
pub type ObservePlayback = Arc<dyn Fn(PlaybackState) + Send + Sync>;

pub fn play_hls(
    dll: &Path,
    stream: HlsPlayback,
    settings: PlaybackSettings,
    resume: PlaybackState,
    appearance: Appearance,
    _context_menu: bool,
    observer: impl Fn(PlaybackState) + Send + Sync + 'static,
) -> Result<(), String> {
    play_network(
        dll,
        Source::Hls(stream, None, None),
        settings,
        resume,
        appearance,
        observer,
    )
}

pub fn play_hls_catalog(
    dll: &Path,
    stream: HlsPlayback,
    episodes: Option<CatalogEpisodes>,
    settings: PlaybackSettings,
    resume: PlaybackState,
    appearance: Appearance,
    observer: impl Fn(PlaybackState) + Send + Sync + 'static,
) -> Result<(), String> {
    play_network(
        dll,
        Source::Hls(stream, episodes, Some(Arc::new(observer))),
        settings,
        resume,
        appearance,
        |_| {},
    )
}

pub fn play_http(
    dll: &Path,
    stream: HttpPlayback,
    settings: PlaybackSettings,
    resume: PlaybackState,
    appearance: Appearance,
    observer: impl Fn(PlaybackState) + Send + Sync + 'static,
) -> Result<(), String> {
    play_network(
        dll,
        Source::Http(stream),
        settings,
        resume,
        appearance,
        observer,
    )
}

pub struct HttpPlayback {
    pub url: String,
    pub title: String,
    pub ca_file: PathBuf,
    pub options: iluha_native_player::HttpOptions,
}

fn play_network(
    dll: &Path,
    source: Source,
    settings: PlaybackSettings,
    resume: PlaybackState,
    appearance: Appearance,
    observer: impl Fn(PlaybackState) + Send + Sync + 'static,
) -> Result<(), String> {
    thread::scope(|scope| {
        thread::Builder::new()
            .name("native-player-network-ui".into())
            .spawn_scoped(scope, move || {
                run_window(
                    dll,
                    source,
                    EpisodePlayback {
                        http: None,
                        observe: None,
                        sections: None,
                        settings,
                        resume: Some(resume),
                        sidecars: None,
                        release: None,
                    },
                    appearance,
                    Trace::default(),
                    Arc::new(observer),
                )
            })
            .map_err(|error| error.to_string())?
            .join()
            .map_err(|_| "Поток нативного плеера завершился с ошибкой".to_owned())?
    })
}

enum Source {
    Local {
        files: Vec<PathBuf>,
        index: usize,
        host: Option<(QueueServices, PrepareEpisode)>,
    },
    Hls(
        HlsPlayback,
        Option<CatalogEpisodes>,
        Option<ObservePlayback>,
    ),
    Http(HttpPlayback),
}

#[derive(Clone)]
enum Media {
    Local(PathBuf),
    Hls {
        variant: HlsVariant,
        options: HlsOptions,
    },
    Http {
        url: String,
        ca_file: PathBuf,
        options: iluha_native_player::HttpOptions,
    },
}

fn run_window(
    dll: &Path,
    source: Source,
    mut first: EpisodePlayback,
    mut appearance: Appearance,
    trace: Trace,
    observer: ObservePlayback,
) -> Result<(), String> {
    if !dll.is_absolute() {
        return Err("An absolute libmpv path is required".into());
    }
    let dll = dll.canonicalize().map_err(|error| error.to_string())?;
    if !dll.is_file() {
        return Err("The libmpv DLL does not exist".into());
    }
    if let Some(window) = &appearance.window_session {
        let controls = window.controls();
        appearance.output.profile = controls.profile.unwrap_or(appearance.output.profile);
        appearance.output.stream_buffer = controls
            .stream_buffer
            .unwrap_or(appearance.output.stream_buffer);
        appearance.output.loudnorm = controls.loudnorm.unwrap_or(appearance.output.loudnorm);
        appearance.output.fade_seconds = controls
            .fade_seconds
            .unwrap_or(appearance.output.fade_seconds);
    }
    let started = Instant::now();
    let (wake, updates) = async_channel::bounded(1);
    let failure = Arc::new(Mutex::new(None));
    let start_session: ui::OpenMedia = Arc::new({
        let dll = dll.clone();
        let output = appearance.output.clone();
        let window_session = appearance.window_session.clone();
        let failure = Arc::clone(&failure);
        let wake = wake.clone();
        move |media: Media, options: EpisodePlayback, started: Instant| -> Result<_, String> {
            options.settings.validate()?;
            let media = match (&media, &options.http) {
                (Media::Local(path), Some((ca_file, network))) => Media::Http {
                    url: path.to_str().ok_or("Некорректная HTTP ссылка")?.to_owned(),
                    ca_file: ca_file.clone(),
                    options: network.clone(),
                },
                _ => media,
            };
            let restart = (media.clone(), options.clone());
            let failure = Arc::clone(&failure);
            let wake = wake.clone();
            let observer = options.observe.unwrap_or_else(|| Arc::clone(&observer));
            let snapshot = Arc::new(Mutex::new(PlaybackState::default()));
            let stream_choice = match &media {
                Media::Hls { variant, options } => {
                    Some(Arc::new(iluha_native_player::StreamChoice {
                        voice_id: options.voice_id.clone(),
                        quality: variant.label.clone(),
                    }))
                }
                _ => None,
            };
            let (default_audio, default_subtitles) = match &media {
                Media::Hls { options, .. } => (
                    options.audio_language.is_empty(),
                    options.subtitle_language.is_empty(),
                ),
                _ => (true, true),
            };
            let (media, engine) = match media {
                Media::Local(path) => {
                    if !path.is_absolute() {
                        return Err("Для воспроизведения нужен абсолютный путь".into());
                    }
                    let media = path.canonicalize().map_err(|error| error.to_string())?;
                    if !media.is_file() {
                        return Err("Для воспроизведения нужен локальный файл".into());
                    }
                    let media = media
                        .to_str()
                        .ok_or("Путь к файлу должен быть в UTF-8")?
                        .to_owned();
                    (
                        media,
                        Engine::new(
                            &dll,
                            options.settings,
                            options.sidecars.as_ref(),
                            options.release,
                        ),
                    )
                }
                Media::Hls {
                    variant,
                    options: mut network,
                } => {
                    network.bitrate = variant.bitrate;
                    network.local_playlist = variant.localized;
                    if let Some(headers) = variant.headers {
                        network.headers = headers;
                    }
                    (
                        variant.url,
                        Engine::new_hls(&dll, options.settings, &network),
                    )
                }
                Media::Http {
                    url,
                    ca_file,
                    options: network,
                } => (
                    url,
                    Engine::new_http(&dll, options.settings, &ca_file, &network),
                ),
            };
            let engine = engine.map_err(|error: Box<dyn Error>| {
                observer(PlaybackState {
                    phase: PlaybackPhase::Failed,
                    ..PlaybackState::default()
                });
                error.to_string()
            })?;
            let mut output = output.clone();
            if let Some(window) = &window_session {
                let controls = window.controls();
                output.profile = controls.profile.unwrap_or(output.profile);
                output.stream_buffer = controls.stream_buffer.unwrap_or(output.stream_buffer);
            }
            engine.configure_output(&output, default_audio, default_subtitles);
            stage(trace, started, "mpv_ready");
            let (on_stop, stopped) = std::sync::mpsc::sync_channel(1);
            let worker = engine
                .start(
                    started,
                    {
                        let wake = wake.clone();
                        let failure = Arc::clone(&failure);
                        move |error| {
                            *failure
                                .lock()
                                .unwrap_or_else(std::sync::PoisonError::into_inner) = Some(error);
                            let _ = wake.try_send(());
                        }
                    },
                    {
                        let snapshot = Arc::clone(&snapshot);
                        let wake = wake.clone();
                        move |mut state| {
                            state.stream_choice = stream_choice.clone();
                            if trace.state {
                                println!(
                                    "state ms={:.3} {state:?}",
                                    started.elapsed().as_secs_f64() * 1000.0
                                );
                            }
                            *snapshot
                                .lock()
                                .unwrap_or_else(std::sync::PoisonError::into_inner) = state.clone();
                            observer(state);
                            let _ = wake.try_send(());
                        }
                    },
                    move || {
                        let _ = on_stop.try_send(());
                    },
                )
                .map_err(|error| error.to_string())?;
            Ok(ui::OpenSession {
                engine,
                worker,
                stopped,
                restart,
                wake,
                media,
                resume: options.resume,
                section_analysis: options.sections,
                snapshot,
                failure,
                trace,
                started,
            })
        }
    });
    let initial = start_session.clone();
    let open_media = start_session.clone();
    let network = !matches!(&source, Source::Local { .. });
    let (first_media, title, mut queue, stream, smtc_media) = match source {
        Source::Local { files, index, host } => {
            let path = files
                .get(index)
                .ok_or("В очереди нет выбранного файла")?
                .clone();
            let (services, transition) = match host {
                Some((services, prepare_episode)) => {
                    let transition: ui::OpenEpisode = Arc::new(move |path| {
                        path.clone()
                            .zip(prepare_episode(path)?)
                            .map(|(path, options)| {
                                start_session(Media::Local(path), options, Instant::now())
                            })
                            .transpose()
                    });
                    (Some(services), Some(transition))
                }
                None => (None, None),
            };
            let queue = ui::Queue::new(files, index, transition, services);
            let title = queue.title(&path);
            let smtc_media = Some(SmtcMedia::Local(path.to_string_lossy().into_owned()));
            (Media::Local(path), title, queue, None, smtc_media)
        }
        Source::Hls(stream, episodes, observe) => {
            first.observe = observe.clone();
            let smtc = stream.smtc.clone().unwrap_or_else(|| SmtcMedia::Stream {
                title: stream.title.clone(),
                episode_number: None,
                episode_title: String::new(),
            });
            let variant = stream
                .renditions
                .variants
                .get(stream.renditions.selected)
                .ok_or("Для потока не указано качество")?
                .clone();
            let base = first.settings;
            let open: ui::OpenVariant = Arc::new(move |variant, options, resume, observe| {
                let settings = PlaybackSettings {
                    volume: resume.volume.unwrap_or(base.volume),
                    muted: resume.muted.unwrap_or(base.muted),
                    ..base
                };
                start_session(
                    Media::Hls { variant, options },
                    EpisodePlayback {
                        http: None,
                        observe,
                        sections: None,
                        settings,
                        resume: Some(resume),
                        sidecars: None,
                        release: None,
                    },
                    Instant::now(),
                )
            });
            (
                Media::Hls {
                    variant,
                    options: stream.renditions.options.clone(),
                },
                stream.title,
                ui::Queue::new(Vec::new(), 0, None, None),
                Some(ui::StreamControls {
                    smtc: smtc.clone(),
                    subtitle_pending: (!first.resume.as_ref().is_some_and(|state| {
                        state.subtitles == Some(iluha_native_player::TrackSelection::Off)
                            || state.provider_subtitle.is_some()
                    }))
                    .then(|| stream.renditions.default_subtitle())
                    .flatten(),
                    renditions: stream.renditions,
                    episodes,
                    observe,
                    voices: stream.voices,
                    resolving_voice: false,
                    recovery: ui::stream_recovery::Recovery::default(),
                    open,
                }),
                Some(smtc),
            )
        }
        Source::Http(stream) => {
            let smtc = SmtcMedia::Stream {
                title: stream.title.clone(),
                episode_number: None,
                episode_title: String::new(),
            };
            (
                Media::Http {
                    url: stream.url,
                    ca_file: stream.ca_file,
                    options: stream.options,
                },
                stream.title,
                ui::Queue::new(Vec::new(), 0, None, None),
                None,
                Some(smtc),
            )
        }
    };
    let prepare = move || initial(first_media, first, started);
    let queue_updates = queue.take_updates();
    // OLE, the GPUI window and the device stay on their owning thread.
    // libmpv initialization uses an independent thread and normally finishes before the window.
    let prepare = if trace.serial_init {
        Prepare::Ready(prepare())
    } else {
        Prepare::Concurrent(
            thread::Builder::new()
                .name("native-player-init".into())
                .spawn(prepare)
                .map_err(|error| error.to_string())?,
        )
    };
    let outcome = failure.clone();
    let closing_worker = Rc::new(RefCell::new(None));
    let window_worker = closing_worker.clone();
    // The host executable owns its Win32 manifest. Start the Windows backend without the
    // facade's cross-platform feature, which unconditionally embeds its own manifest.
    let platform = gpui_windows::WindowsPlatform::new(false).map_err(|error| error.to_string())?;
    let app = gpui::Application::with_platform(Rc::new(platform)).with_assets(icons::Icons);
    stage(trace, started, "platform_created");
    app.run(move |cx: &mut App| {
        stage(trace, started, "platform_gpu_ready");
        cx.set_quit_mode(QuitMode::LastWindowClosed);
        cx.on_window_closed(|cx, _| {
            // Stop GPUI's vsync and release its text renderer's GPU state before platform exit.
            let detach = cx.request_windowing(WindowingRequest::Headless);
            cx.foreground_executor()
                .spawn(async move {
                    if let Err(error) = detach.await {
                        eprintln!("GPUI GPU teardown: {error}");
                    }
                })
                .detach();
        })
        .detach();
        let prepared = match prepare {
            Prepare::Ready(result) => result,
            Prepare::Concurrent(thread) => thread
                .join()
                .unwrap_or_else(|_| Err("Playback initialization thread failed".to_owned())),
        };
        let session = match prepared {
            Ok(session) => session,
            Err(error) => {
                *failure
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner) = Some(error);
                cx.quit();
                return;
            }
        };
        let bounds = appearance
            .window_session
            .as_ref()
            .and_then(WindowSession::geometry)
            .and_then(|([x, y, width, height], maximized)| {
                if ![x, y, width, height].iter().all(|value| value.is_finite())
                    || width < 420.0
                    || height < 240.0
                {
                    return None;
                }
                let origin = point(px(x), px(y));
                let title_bar = point(px(x + width.min(200.0) / 2.0), px(y + 12.0));
                let display = cx
                    .displays()
                    .into_iter()
                    .find(|display| display.bounds().contains(&title_bar))?;
                let screen = display.bounds();
                let bounds = Bounds::new(
                    origin,
                    size(
                        px(width).min(screen.size.width),
                        px(height).min(screen.size.height),
                    ),
                );
                Some(if maximized {
                    WindowBounds::Maximized(bounds)
                } else {
                    WindowBounds::Windowed(bounds)
                })
            })
            .unwrap_or_else(|| {
                WindowBounds::Windowed(Bounds::centered(None, size(px(1280.0), px(720.0)), cx))
            });
        let window_session = appearance.window_session.clone();
        let window_failure = failure.clone();
        if let Err(error) = cx.open_window(
            WindowOptions {
                window_bounds: Some(bounds),
                window_min_size: Some(size(px(420.0), px(240.0))),
                titlebar: None,
                ..Default::default()
            },
            |window, cx| {
                stage(trace, started, "window_created");
                window.set_window_title(&title);
                let player = cx.new(|cx: &mut gpui::Context<ui::Player>| {
                    let focus = cx.focus_handle();
                    focus.focus(window, cx);
                    let updates = cx.spawn_in(window, async move |entity, cx| {
                        while updates.recv().await.is_ok() {
                            if entity
                                .update_in(cx, |player, window, cx| player.refresh(window, cx))
                                .is_err()
                            {
                                break;
                            }
                        }
                    });
                    let mut player = ui::Player::new(
                        ui::WindowMedia {
                            session,
                            open_media,
                            queue,
                            stream,
                            network,
                            title,
                            smtc_media,
                            preview_dll: dll,
                        },
                        appearance,
                        focus,
                        updates,
                        window_worker.clone(),
                        window,
                        cx,
                    );
                    if let Some(queue_updates) = queue_updates {
                        player.watch_queue(queue_updates, window, cx);
                    }
                    player.watch_smtc(window, cx);
                    player
                });
                player.read(cx).restore_topmost(window);
                let closing = player.downgrade();
                window.on_window_should_close(cx, move |window, cx| {
                    if let Some(player) = closing.upgrade() {
                        player.read(cx).close(window);
                    }
                    // GPUI revokes the OLE drop target before destroying its HWND.
                    // Letting WM_CLOSE reach DefWindowProc reverses that order.
                    window.remove_window();
                    false
                });
                if let Some(session) = window_session {
                    let closing = player.downgrade();
                    window
                        .spawn(cx, async move |cx| {
                            if session.close.recv().await.is_ok() {
                                let _ = closing.update_in(cx, |player, window, _| {
                                    player.close(window);
                                    window.remove_window();
                                });
                            }
                        })
                        .detach();
                }
                player
            },
        ) {
            *window_failure
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner) = Some(error.to_string());
            cx.quit();
        }
        cx.activate(true);
    });
    if let Some(worker) = closing_worker.take() {
        drop(worker);
        println!("clean_shutdown=1");
    }
    let outcome = outcome
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .take();
    outcome.map_or(Ok(()), Err)
}

enum Prepare<T> {
    Ready(Result<T, String>),
    Concurrent(thread::JoinHandle<Result<T, String>>),
}

pub(crate) fn stage(trace: Trace, started: Instant, name: &str) {
    if trace.startup {
        println!(
            "startup {name} ms={:.3}",
            started.elapsed().as_secs_f64() * 1000.0
        );
    }
}
