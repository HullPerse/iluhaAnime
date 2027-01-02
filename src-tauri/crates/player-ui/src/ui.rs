use crate::theme::*;
use crate::{
    Appearance, CatalogVoices, HlsRenditions, HlsVariant, QueueCard, QueueChange, QueueServices,
    QueueUpdates, Trace, video::Video,
};
#[path = "catalog_queue.rs"]
mod catalog_queue;
#[path = "chrome.rs"]
mod chrome;
#[path = "sections.rs"]
mod sections;
#[path = "shortcuts.rs"]
mod shortcuts;
pub use shortcuts::Shortcut;
use shortcuts::{JumpInput, PlaylistCursor};
#[path = "stream_recovery.rs"]
pub(super) mod stream_recovery;
#[path = "timeline_preview.rs"]
mod timeline_preview;
use async_channel::Sender;
use gpui::{
    Context, Div, FocusHandle, IntoElement, MouseButton, Pixels, Point, Render, Task, Window, div,
    gpu_canvas, point, prelude::*, px, rgb,
};
use iluha_native_player::{
    HlsOptions, PlaybackPhase, PlaybackProfile, PlaybackState, SeekWindow, StreamBuffer,
    TrackSelection,
    smtc::{PlayerSmtc, SmtcAction, SmtcInput, SmtcMedia, SmtcObserve, SmtcSettings, WindowsSmtc},
    ui_host::{Command, Engine, MediaInfo, Seek, Track, TrackKind, Worker},
};
use std::{
    cell::{Cell, RefCell},
    collections::HashMap,
    path::{Path, PathBuf},
    rc::Rc,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};
use timeline_preview::TimelinePreview;

const HEADER_HEIGHT: f32 = 26.0;
const MAX_DEVICE_RECOVERIES: u8 = 2;
const MENU_WIDTH: f32 = 240.0;
const MENU_ROW_HEIGHT: f32 = 28.0;
const NO_MENU_ROW: usize = usize::MAX;
const SELECT_ROW_HEIGHT: f32 = 26.0;
const SELECT_MAX_HEIGHT: f32 = 192.0;
const SELECT_GAP: f32 = 4.0;
const SPEEDS: [f64; 6] = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
const MENU_ITEMS: [(&str, &str); 15] = [
    ("Play", "Воспроизведение"),
    ("Captions", "Субтитры"),
    ("Volume2", "Аудио"),
    ("ListVideo", "Главы"),
    ("Gauge", "Скорость"),
    ("Repeat", "Поведение в конце файла"),
    ("Maximize", "Полный экран"),
    ("Monitor", "Вид"),
    ("ListVideo", "Плейлист"),
    ("Settings", "Настройки"),
    ("Keyboard", "Горячие клавиши"),
    ("Pin", "Поверх окон"),
    ("Volume2", "Озвучки"),
    ("Monitor", "Качество"),
    ("Gauge", "Битрейт"),
];
const CHAPTERS: usize = 3;
const SPEED: usize = 4;
const EOF: usize = 5;
const FULLSCREEN: usize = 6;
const VIEW: usize = 7;
const PLAYLIST: usize = 8;
const SETTINGS: usize = 9;
const SHORTCUTS: usize = 10;
const TOPMOST: usize = 11;
const VOICES: usize = 12;
const QUALITY: usize = VOICES + 1;
const RADIO_QUALITY: usize = QUALITY + 1;
const PROFILE: usize = RADIO_QUALITY + 1;
const STREAM_BUFFER: usize = PROFILE + 1;

#[derive(Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum ViewMode {
    Normal,
    Compact,
    Minimal,
}

impl ViewMode {
    fn label(self) -> &'static str {
        match self {
            Self::Normal => "Обычный",
            Self::Compact => "Компактный",
            Self::Minimal => "Минимальный",
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Panel {
    Settings,
    Shortcuts,
    StreamStatistics,
    JumpToTime,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
enum SettingsTab {
    #[default]
    Screen,
    Playback,
    Sound,
}

impl SettingsTab {
    const ALL: [Self; 3] = [Self::Screen, Self::Playback, Self::Sound];

    fn label(self) -> &'static str {
        match self {
            Self::Screen => "Экран",
            Self::Playback => "Воспроизведение",
            Self::Sound => "Звук и субтитры",
        }
    }

    fn navigate(self, key: &str) -> Option<Self> {
        let index = self as usize;
        let last = Self::ALL.len() - 1;
        let next = match key {
            "left" => {
                if index == 0 {
                    last
                } else {
                    index - 1
                }
            }
            "right" => (index + 1) % Self::ALL.len(),
            "home" => 0,
            "end" => last,
            _ => return None,
        };
        Some(Self::ALL[next])
    }

    fn activate(self, current: Self) -> Option<Self> {
        (self != current).then_some(self)
    }
}

#[cfg(test)]
mod settings_tab_tests {
    use super::SettingsTab;

    #[test]
    fn selected_tab_cannot_be_reactivated() {
        for tab in SettingsTab::ALL {
            assert_eq!(tab.activate(tab), None);
        }
        assert_eq!(
            SettingsTab::Playback.activate(SettingsTab::Screen),
            Some(SettingsTab::Playback)
        );
    }

    #[test]
    fn keyboard_navigation_wraps_and_supports_home_end() {
        assert_eq!(
            SettingsTab::Screen.navigate("left"),
            Some(SettingsTab::Sound)
        );
        assert_eq!(
            SettingsTab::Sound.navigate("right"),
            Some(SettingsTab::Screen)
        );
        assert_eq!(
            SettingsTab::Sound.navigate("home"),
            Some(SettingsTab::Screen)
        );
        assert_eq!(
            SettingsTab::Screen.navigate("end"),
            Some(SettingsTab::Sound)
        );
        assert_eq!(SettingsTab::Screen.navigate("unknown"), None);
        assert_eq!(
            SettingsTab::Screen.navigate("right"),
            Some(SettingsTab::Playback)
        );
    }
}

pub(super) struct ClosingPlayback {
    video: Option<crate::video::ClosingVideo>,
    stopped: Option<std::sync::mpsc::Receiver<()>>,
    _worker: Worker,
}

impl Drop for ClosingPlayback {
    fn drop(&mut self) {
        if let Some(video) = self.video.take() {
            if let Some(stopped) = self.stopped.take()
                && let Err(std::sync::mpsc::RecvTimeoutError::Timeout) =
                    stopped.recv_timeout(Duration::from_secs(2))
            {
                eprintln!("video stop acknowledgement timed out");
            }
            drop(video);
        }
    }
}

struct Session {
    // Drop video and its wake callback before joining the libmpv session thread.
    video: RefCell<Video>,
    worker: RefCell<Option<Worker>>,
    stopped: RefCell<Option<std::sync::mpsc::Receiver<()>>>,
    engine: Arc<Engine>,
    restart: (crate::Media, crate::EpisodePlayback),
    device_changed: Cell<bool>,
    render_failed: Cell<bool>,
    trace: Trace,
    started: Instant,
    wake: Sender<()>,
    snapshot: Arc<Mutex<PlaybackState>>,
    failure: Arc<Mutex<Option<String>>>,
    section_analysis: Option<crate::SectionAnalysis>,
}

pub struct OpenSession {
    pub engine: Arc<Engine>,
    pub worker: Worker,
    pub(super) stopped: std::sync::mpsc::Receiver<()>,
    pub(super) restart: (crate::Media, crate::EpisodePlayback),
    pub wake: Sender<()>,
    pub media: String,
    pub resume: Option<PlaybackState>,
    pub section_analysis: Option<crate::SectionAnalysis>,
    pub snapshot: Arc<Mutex<PlaybackState>>,
    pub failure: Arc<Mutex<Option<String>>>,
    pub trace: Trace,
    pub started: Instant,
}

impl Session {
    fn new(open: OpenSession) -> Self {
        Self {
            video: RefCell::new(Video::new(
                open.media,
                open.resume,
                open.trace,
                open.started,
            )),
            worker: RefCell::new(Some(open.worker)),
            stopped: RefCell::new(Some(open.stopped)),
            engine: open.engine,
            restart: open.restart,
            device_changed: Cell::new(false),
            render_failed: Cell::new(false),
            trace: open.trace,
            started: open.started,
            wake: open.wake,
            snapshot: open.snapshot,
            failure: open.failure,
            section_analysis: open.section_analysis,
        }
    }

    fn report_error(&self, error: String) {
        eprintln!("{error}");
        *self
            .failure
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner) = Some(error);
    }

    fn state(&self) -> PlaybackState {
        let mut state = self
            .snapshot
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .clone();
        if self.render_failed.get() {
            state.phase = PlaybackPhase::Failed;
            state.seeking = false;
        }
        state
    }

    fn send(&self, command: Command) -> Result<(), String> {
        self.worker
            .borrow()
            .as_ref()
            .ok_or("Playback is closing")?
            .send(command)
    }

    fn seek(&self, seek: Seek) -> Result<(), String> {
        self.worker
            .borrow()
            .as_ref()
            .ok_or("Playback is closing")?
            .seek(seek)
    }
}

struct Drag {
    rail: chrome::Rail,
    range: SeekWindow,
    media_info: Option<Arc<MediaInfo>>,
    seconds: f64,
    preview: Option<(Instant, f64)>,
}

impl Drag {
    fn at(&self, x: Pixels, snap: bool) -> f64 {
        let time = self.range.start + self.rail.fraction(x) * (self.range.end - self.range.start);
        if snap
            && let Some(info) = &self.media_info
            && !info.chapters.is_empty()
        {
            return info
                .chapters
                .iter()
                .map(|chapter| chapter.time)
                .chain([self.range.end])
                .filter(|edge| *edge >= self.range.start && *edge <= self.range.end)
                .min_by(|a, b| (a - time).abs().total_cmp(&(b - time).abs()))
                .filter(|edge| (edge - time).abs() <= 20.0)
                .unwrap_or(time);
        }
        time
    }
}

#[derive(Clone, Copy)]
struct PendingSeek {
    target: f64,
    at: Instant,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum SkipSource {
    Provider(usize, crate::SectionKind),
    Chapter(usize),
    Detected(usize, crate::SectionKind),
}

struct ChapterPrompt {
    source: SkipSource,
    last_position: f64,
    shown: Instant,
    end: f64,
    offer_next: bool,
}

#[derive(Clone, Copy)]
enum Action {
    Playback,
    Retry,
    Replay,
    Close,
    Frame(bool),
    SelectSpeed(f64),
    Profile(PlaybackProfile),
    StreamBuffer(StreamBuffer),
    SelectTrack(TrackKind, Option<i64>),
    ProviderSubtitle(usize),
    Quality(usize),
    RadioQuality(usize),
    Voice(usize),
    Seek(f64),
    SeekChapter(f64),
    View(ViewMode),
    End(EndAction),
    Episode(usize),
    Playlist,
    Panel(Panel),
    Fullscreen,
    Cinema,
    Topmost,
}

#[derive(Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EndAction {
    None,
    Pause,
    Next,
    Repeat,
}

impl EndAction {
    pub fn from_setting(value: &str) -> Option<Self> {
        match value {
            "none" => Some(Self::None),
            "pause" => Some(Self::Pause),
            "next" => Some(Self::Next),
            "repeat" => Some(Self::Repeat),
            _ => None,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::None => "Остановиться после файла",
            Self::Pause => "Пауза в конце",
            Self::Next => "Следующий файл",
            Self::Repeat => "Повторять файл",
        }
    }
}

pub(super) type OpenEpisode =
    Arc<dyn Fn(Option<PathBuf>) -> Result<Option<OpenSession>, String> + Send + Sync>;
pub(super) type OpenMedia = Arc<
    dyn Fn(crate::Media, crate::EpisodePlayback, Instant) -> Result<OpenSession, String>
        + Send
        + Sync,
>;
pub(super) type OpenVariant = Arc<
    dyn Fn(
            HlsVariant,
            HlsOptions,
            PlaybackState,
            Option<crate::ObservePlayback>,
        ) -> Result<OpenSession, String>
        + Send
        + Sync,
>;

pub(super) struct StreamControls {
    pub smtc: SmtcMedia,
    pub renditions: HlsRenditions,
    pub episodes: Option<crate::CatalogEpisodes>,
    pub observe: Option<crate::ObservePlayback>,
    pub voices: Option<CatalogVoices>,
    pub resolving_voice: bool,
    pub subtitle_pending: Option<usize>,
    pub recovery: stream_recovery::Recovery,
    pub open: OpenVariant,
}

pub(super) struct WindowMedia {
    pub session: OpenSession,
    pub open_media: OpenMedia,
    pub queue: Queue,
    pub stream: Option<StreamControls>,
    pub network: bool,
    pub title: String,
    pub smtc_media: Option<SmtcMedia>,
    pub preview_dll: PathBuf,
}

pub(super) struct Queue {
    files: Vec<PathBuf>,
    index: Option<usize>,
    open: Option<OpenEpisode>,
    services: Option<QueueServices>,
    adding: bool,
    loading_card: bool,
    cards: HashMap<PathBuf, Option<QueueCard>>,
    opening_path: Option<PathBuf>,
    initial_labels_pending: bool,
}

impl Queue {
    pub(super) fn new(
        files: Vec<PathBuf>,
        index: usize,
        open: Option<OpenEpisode>,
        services: Option<QueueServices>,
    ) -> Self {
        let index = (index < files.len()).then_some(index);
        let initial_labels_pending = services.is_some() && files.len() > 1;
        Self {
            files,
            index,
            open,
            services,
            initial_labels_pending,
            adding: false,
            loading_card: false,
            cards: HashMap::new(),
            opening_path: None,
        }
    }

    pub(super) fn take_updates(&mut self) -> Option<QueueUpdates> {
        self.services
            .as_mut()
            .and_then(|services| services.updates.take())
    }

    fn position(&self, path: &Path) -> Option<usize> {
        let key = queue_path_key(path);
        self.files
            .iter()
            .position(|file| queue_path_key(file) == key)
    }

    pub(super) fn title(&self, path: &Path) -> String {
        self.services
            .as_ref()
            .and_then(|services| services.labels.get(path))
            .cloned()
            .unwrap_or_else(|| episode_title(path))
    }

    fn remove(&mut self, index: usize) {
        let path = self.files.remove(index);
        self.cards.remove(&path);
        if let Some(services) = &mut self.services {
            services.labels.remove(&path);
        }
        self.index = self.index.and_then(|active| match active.cmp(&index) {
            std::cmp::Ordering::Less => Some(active),
            std::cmp::Ordering::Equal => {
                self.files.len().checked_sub(1).map(|last| last.min(index))
            }
            std::cmp::Ordering::Greater => Some(active - 1),
        });
    }

    fn append_unique(
        &mut self,
        files: impl IntoIterator<Item = PathBuf>,
        labels: &mut crate::QueueLabels,
    ) -> usize {
        let old_len = self.files.len();
        for path in files {
            if self.position(&path).is_none() {
                if let Some(label) = labels.remove(&path)
                    && let Some(services) = &mut self.services
                {
                    services.labels.insert(path.clone(), label);
                }
                self.files.push(path);
            }
        }
        self.files.len() - old_len
    }

    fn active_path(&self) -> Option<&Path> {
        self.index.map(|index| self.files[index].as_path())
    }

    fn opening_target_changed(&mut self) -> bool {
        self.opening_path
            .take()
            .is_some_and(|path| Some(path.as_path()) != self.active_path())
    }
}

fn queue_path_key(path: &Path) -> String {
    path.to_string_lossy().replace('/', "\\").to_lowercase()
}

fn move_queue_item(
    files: &mut Vec<PathBuf>,
    active: &mut Option<usize>,
    from: usize,
    to: usize,
) -> bool {
    if from == to || from >= files.len() || to >= files.len() {
        return false;
    }
    let path = files.remove(from);
    files.insert(to, path);
    *active = active.map(|active| {
        if active == from {
            to
        } else if from < active && active <= to {
            active - 1
        } else if to <= active && active < from {
            active + 1
        } else {
            active
        }
    });
    true
}

fn collect_dropped_media(
    paths: impl IntoIterator<Item = PathBuf>,
    classify: &dyn Fn(&Path) -> Option<crate::DropMedia>,
) -> (Vec<PathBuf>, Vec<(PathBuf, bool)>) {
    let mut videos = Vec::new();
    let mut tracks = Vec::new();
    for path in paths {
        if videos.len() + tracks.len() >= 128 {
            break;
        }
        if !path.is_absolute() || !path.is_file() {
            continue;
        }
        match classify(&path) {
            Some(crate::DropMedia::Video) => videos.push(path),
            Some(crate::DropMedia::Audio) => tracks.push((path, false)),
            Some(crate::DropMedia::Subtitle) => tracks.push((path, true)),
            None => {}
        }
    }
    (videos, tracks)
}

pub(super) fn episode_title(path: &Path) -> String {
    path.file_stem()
        .unwrap_or(path.as_os_str())
        .to_string_lossy()
        .into_owned()
}

#[derive(Clone, Copy)]
struct SelectTrigger {
    id: &'static str,
    label: &'static str,
    bounds: gpui::Bounds<Pixels>,
}

#[derive(Clone, Copy)]
struct Menu {
    at: Point<Pixels>,
    pointer_origin: Option<Point<Pixels>>,
    root: usize,
    root_row: usize,
    child: Option<usize>,
    submenu_open: bool,
    select: Option<SelectTrigger>,
    width: Pixels,
    viewport_width: Pixels,
    viewport_height: Pixels,
}

impl Menu {
    fn child_height(self, children: usize) -> Pixels {
        if let Some(trigger) = self.select {
            let above = trigger.bounds.top() - px(SELECT_GAP);
            let below = self.viewport_height - trigger.bounds.bottom() - px(SELECT_GAP);
            return px((children as f32 * SELECT_ROW_HEIGHT + 4.0).min(SELECT_MAX_HEIGHT))
                .min(above.max(below).max(px(0.0)));
        }
        px((children as f32 * MENU_ROW_HEIGHT + 8.0).min(262.0)).min(self.viewport_height)
    }

    fn child_left(self) -> Pixels {
        if self.select.is_some() {
            self.at.x
        } else {
            let right = self.at.x + self.width - px(1.0);
            let width = self.child_width();
            let space_right = self.viewport_width - right;
            if space_right < width && self.at.x > space_right {
                (self.at.x - width + px(1.0)).max(px(0.0))
            } else {
                right.min(self.viewport_width - width)
            }
        }
    }

    fn child_width(self) -> Pixels {
        if self.select.is_none() && matches!(self.root, 1 | 2) {
            px(320.0).min(
                self.at
                    .x
                    .max(self.viewport_width - self.at.x - self.width + px(1.0)),
            )
        } else {
            self.width
        }
    }

    fn child_top(self, children: usize) -> Pixels {
        if let Some(trigger) = self.select {
            let below = trigger.bounds.bottom() + px(SELECT_GAP);
            let height = self.child_height(children);
            return if below + height <= self.viewport_height {
                below
            } else {
                (trigger.bounds.top() - px(SELECT_GAP) - height).max(px(0.0))
            };
        }
        let preferred = self.at.y + px(self.root_row as f32 * MENU_ROW_HEIGHT);
        preferred.min(self.viewport_height - self.child_height(children))
    }

    fn contains(self, point: Point<Pixels>, children: usize, root_height: Pixels) -> bool {
        let x = point.x - self.at.x;
        let y = point.y - self.at.y;
        let in_root = self.select.is_none()
            && x >= px(0.0)
            && x < self.width
            && y >= px(0.0)
            && y < root_height.min(self.viewport_height);
        let child_top = self.child_top(children) - self.at.y;
        let child_x = self.child_left() - self.at.x;
        in_root
            || self
                .select
                .is_some_and(|trigger| trigger.bounds.contains(&point))
            || ((self.select.is_some() || self.submenu_open)
                && children > 0
                && x >= child_x
                && x < child_x + self.child_width()
                && y >= child_top
                && y < child_top + self.child_height(children))
    }
}
pub struct Player {
    network: bool,
    session: Rc<Session>,
    closing_worker: Rc<RefCell<Option<ClosingPlayback>>>,
    window_session: Option<crate::WindowSession>,
    always_on_top: bool,
    open_media: OpenMedia,
    device_recoveries: u8,
    gpu_checkpoint: Option<PlaybackState>,
    queue: Queue,
    stream: Option<StreamControls>,
    subtitle_fetch: Option<Task<()>>,
    voice_request: Option<Task<()>>,
    refresh_request: Option<(tokio_util::sync::DropGuard, Task<()>)>,
    switching: bool,
    root_focus: FocusHandle,
    timeline_focus: FocusHandle,
    drag: Option<Drag>,
    seek: Option<PendingSeek>,
    chapter_seek: Option<(f64, f64)>,
    chapter_offset: i8,
    remaining: bool,
    menu: Option<Menu>,
    menu_root_scroll: gpui::ScrollHandle,
    menu_child_scroll: gpui::ScrollHandle,
    title: String,
    media_requested: bool,
    view: ViewMode,
    minimal_cursor_hidden: bool,
    cinema: bool,
    auto_hide: bool,
    timeline_images: bool,
    fullscreen_auto_hide: bool,
    bars_activity: Instant,
    bars_timer: Option<Task<()>>,
    end_action: EndAction,
    profile: PlaybackProfile,
    stream_buffer: StreamBuffer,
    loudnorm: bool,
    fade_seconds: u8,
    loaded_audio_effects: (bool, u8, Option<f64>),
    applied_audio_effects: Option<(bool, u8, Option<f64>)>,
    playlist: bool,
    playlist_cursor: Option<PlaylistCursor>,
    playlist_scroll: gpui::UniformListScrollHandle,
    neighbor_preview: Option<(bool, Pixels)>,
    neighbor_hover: Option<(bool, Task<()>)>,
    catalog_request: Option<catalog_queue::Request>,
    catalog_eof_requested: bool,
    section_detection: Option<sections::Detection>,
    chapter_prompt: Option<ChapterPrompt>,
    chapter_prompt_timer: Option<Task<()>>,
    panel: Option<Panel>,
    statistics_task: Option<Task<()>>,
    panel_focus: FocusHandle,
    panel_return_focus: Option<FocusHandle>,
    settings_tab: SettingsTab,
    settings_tabs_focus: FocusHandle,
    jump_focus: FocusHandle,
    jump: JumpInput,
    volume_drag: Option<(chrome::Rail, f64)>,
    volume_commit: Option<(f64, Instant)>,
    volume_focus: FocusHandle,
    info_osd: Option<Task<()>>,
    pause_on_video_click: bool,
    loupe_enabled: bool,
    loupe_zoom: f32,
    shortcuts: Option<Vec<Shortcut>>,
    shortcut_layout: Option<windows::Win32::UI::Input::KeyboardAndMouse::HKL>,
    video_press: Option<Point<Pixels>>,
    smtc: RefCell<PlayerSmtc<WindowsSmtc>>,
    smtc_media: Option<SmtcMedia>,
    smtc_inputs: Option<async_channel::Receiver<(u64, SmtcInput)>>,
    smtc_generation: Arc<AtomicU64>,
    timeline_preview: RefCell<TimelinePreview>,
    _activation: gpui::Subscription,
    _updates: Task<()>,
}

struct MenuItem {
    label: String,
    hint: &'static str,
    checked: bool,
    action: Action,
}

fn track_label(track: &Track) -> (String, &'static str) {
    let raw_code = track.lang.trim();
    let lower_code = raw_code.to_ascii_lowercase();
    let code = match lower_code.as_str() {
        "" | "mis" | "mul" | "und" | "unknown" | "zxx" => "",
        _ => raw_code,
    };
    let language = match lower_code.as_str() {
        "ar" | "ara" => "Arabic",
        "be" | "bel" => "Belarusian",
        "bg" | "bul" => "Bulgarian",
        "cs" | "ces" | "cze" => "Czech",
        "zh" | "chi" | "zho" => "Chinese",
        "da" | "dan" => "Danish",
        "de" | "deu" | "ger" => "German",
        "nl" | "dut" | "nld" => "Dutch",
        "en" | "eng" => "English",
        "fi" | "fin" => "Finnish",
        "fr" | "fra" | "fre" => "French",
        "hi" | "hin" => "Hindi",
        "hr" | "hrv" => "Croatian",
        "hu" | "hun" => "Hungarian",
        "id" | "ind" => "Indonesian",
        "it" | "ita" => "Italian",
        "ja" | "jpn" => "Japanese",
        "ko" | "kor" => "Korean",
        "no" | "nor" => "Norwegian",
        "pl" | "pol" => "Polish",
        "pt" | "por" => "Portuguese",
        "ro" | "ron" | "rum" => "Romanian",
        "ru" | "rus" => "Russian",
        "sk" | "slk" | "slo" => "Slovak",
        "sl" | "slv" => "Slovenian",
        "es" | "spa" => "Spanish",
        "sr" | "srp" => "Serbian",
        "sv" | "swe" => "Swedish",
        "th" | "tha" => "Thai",
        "tr" | "tur" => "Turkish",
        "uk" | "ukr" => "Ukrainian",
        "vi" | "vie" => "Vietnamese",
        _ => "",
    };
    let mut parts = Vec::new();
    let title = track.title.trim();
    if title.is_empty() {
        if !code.is_empty() {
            parts.push(code.to_owned());
        }
    } else if !code.is_empty() && !title.to_ascii_lowercase().contains(&lower_code) {
        parts.push(format!("{title} [{code}]"));
    } else {
        parts.push(title.to_owned());
    }
    if !track.codec.trim().is_empty() {
        parts.push(track.codec.trim().to_ascii_uppercase());
    }
    if track.kind == TrackKind::Audio
        && let Some(channels) = track.channel_layout().map(str::trim)
        && !channels.is_empty()
        && !channels.to_ascii_lowercase().starts_with("unknown")
    {
        parts.push(channels.to_owned());
    }
    let mut label = if parts.is_empty() {
        format!("#{}", track.id)
    } else {
        parts.join(" - ")
    };
    for (enabled, suffix) in [
        (track.default, " [default]"),
        (track.forced, " [forced]"),
        (track.external, " [external]"),
    ] {
        if enabled {
            label.push_str(suffix);
        }
    }
    (label, language)
}

fn submenu(
    root: usize,
    state: &PlaybackState,
    view: ViewMode,
    end_action: EndAction,
) -> Vec<MenuItem> {
    let item = |label: &str, hint, action| MenuItem {
        label: label.into(),
        hint,
        checked: false,
        action,
    };
    match root {
        0 => vec![
            item(
                if state.paused == Some(true) {
                    "Воспроизвести"
                } else {
                    "Пауза"
                },
                "Space",
                Action::Playback,
            ),
            item("Предыдущий кадр", ",", Action::Frame(false)),
            item("Следующий кадр", ".", Action::Frame(true)),
        ],
        1 | 2 => {
            let kind = if root == 1 {
                TrackKind::Sub
            } else {
                TrackKind::Audio
            };
            let selected = if kind == TrackKind::Sub {
                state.subtitles
            } else {
                state.audio
            };
            let mut tracks: Vec<_> = state
                .media_info
                .iter()
                .flat_map(|info| &info.tracks)
                .filter(|track| track.kind == kind && !track.provider)
                .map(|track| {
                    let (label, hint) = track_label(track);
                    MenuItem {
                        label,
                        hint,
                        checked: match selected {
                            Some(TrackSelection::Id(id)) => id == track.id,
                            Some(TrackSelection::Off) => false,
                            _ => track.selected,
                        },
                        action: Action::SelectTrack(kind, Some(track.id)),
                    }
                })
                .collect();
            if !tracks.is_empty() {
                tracks.sort_by_key(|track| (track.hint.is_empty(), track.hint));
                let checked = tracks.iter().all(|track| !track.checked);
                tracks.insert(
                    0,
                    MenuItem {
                        label: "Выкл.".into(),
                        hint: "",
                        checked,
                        action: Action::SelectTrack(kind, None),
                    },
                );
            }
            tracks
        }
        CHAPTERS => state
            .media_info
            .iter()
            .flat_map(|info| &info.chapters)
            .filter(|chapter| chapter.time.is_finite() && chapter.time >= 0.0)
            .enumerate()
            .map(|(index, chapter)| MenuItem {
                label: format!(
                    "{} · {}",
                    clock(chapter.time as u64),
                    if chapter.title.is_empty() {
                        format!("Глава {}", index + 1)
                    } else {
                        chapter.title.clone()
                    }
                ),
                hint: "",
                checked: false,
                action: Action::SeekChapter(chapter.time),
            })
            .collect(),
        SPEED => SPEEDS
            .into_iter()
            .map(|rate| MenuItem {
                label: format!("{rate}x"),
                hint: "",
                checked: state.speed == Some(rate),
                action: Action::SelectSpeed(rate),
            })
            .collect(),
        EOF if state.live => Vec::new(),
        EOF => [
            EndAction::None,
            EndAction::Pause,
            EndAction::Next,
            EndAction::Repeat,
        ]
        .into_iter()
        .map(|value| MenuItem {
            label: value.label().into(),
            hint: "",
            checked: value == end_action,
            action: Action::End(value),
        })
        .collect(),
        VIEW => [ViewMode::Normal, ViewMode::Compact, ViewMode::Minimal]
            .into_iter()
            .map(|value| MenuItem {
                label: value.label().into(),
                hint: "",
                checked: value == view,
                action: Action::View(value),
            })
            .collect(),
        _ => Vec::new(),
    }
}
impl Player {
    pub(super) fn new(
        media: WindowMedia,
        appearance: Appearance,
        root_focus: FocusHandle,
        updates: Task<()>,
        closing_worker: Rc<RefCell<Option<ClosingPlayback>>>,
        window: &mut Window,
        cx: &Context<Self>,
    ) -> Self {
        let smtc_enabled = appearance.smtc_enabled;
        let smtc_media = media.smtc_media;
        let timeline_preview =
            TimelinePreview::new(media.preview_dll, cx.background_executor().clone());
        let activation = cx.observe_window_activation(window, |player, window, cx| {
            if !window.is_window_active() {
                player.drag = None;
                player.volume_drag = None;
                player.video_press = None;
                player.timeline_preview.get_mut().cancel();
                cx.notify();
            }
        });
        let controls = appearance
            .window_session
            .as_ref()
            .map(crate::WindowSession::controls)
            .unwrap_or_default();
        let end_action = controls.eof.or(appearance.eof).unwrap_or_else(|| {
            media
                .stream
                .as_ref()
                .and_then(|stream| stream.episodes.as_ref())
                .map_or(EndAction::Pause, |episodes| {
                    if episodes.repeat_on_eof {
                        EndAction::Repeat
                    } else if episodes.advance_on_eof {
                        EndAction::Next
                    } else {
                        EndAction::Pause
                    }
                })
        });
        let session = Rc::new(Session::new(media.session));
        if end_action == EndAction::Repeat {
            let _ = session.send(Command::LoopFile(true));
        }
        let (smtc_tx, smtc_inputs) = async_channel::bounded(32);
        let smtc_generation = Arc::new(AtomicU64::new(0));
        let input_generation = Arc::clone(&smtc_generation);
        let transport = WindowsSmtc::new(Self::window_hwnd(window), move |input| {
            let _ = smtc_tx.try_send((input_generation.load(Ordering::Relaxed), input));
        });
        let mut smtc = PlayerSmtc::new(
            SmtcSettings {
                enabled: smtc_enabled,
            },
            transport,
        );
        smtc.set_media(smtc_media.as_ref());
        Self {
            session,
            closing_worker,
            window_session: appearance.window_session,
            always_on_top: controls.always_on_top.unwrap_or(appearance.always_on_top),
            open_media: media.open_media,
            device_recoveries: 0,
            gpu_checkpoint: None,
            queue: media.queue,
            stream: media.stream,
            subtitle_fetch: None,
            voice_request: None,
            refresh_request: None,
            network: media.network,
            switching: false,
            root_focus,
            timeline_focus: cx.focus_handle().tab_stop(true),
            drag: None,
            seek: None,
            chapter_seek: None,
            chapter_offset: controls
                .chapter_offset
                .unwrap_or(appearance.chapter_offset)
                .clamp(-10, 10),
            remaining: false,
            menu: None,
            menu_root_scroll: gpui::ScrollHandle::new(),
            menu_child_scroll: gpui::ScrollHandle::new(),
            title: media.title,
            media_requested: false,
            view: controls.view.unwrap_or(ViewMode::Normal),
            minimal_cursor_hidden: false,
            cinema: false,
            auto_hide: controls.auto_hide.unwrap_or(appearance.auto_hide),
            timeline_images: controls.timeline_images.unwrap_or(true),
            fullscreen_auto_hide: false,
            bars_activity: Instant::now(),
            bars_timer: None,
            end_action,
            profile: appearance.output.profile,
            stream_buffer: appearance.output.stream_buffer,
            loudnorm: appearance.output.loudnorm,
            fade_seconds: appearance.output.fade_seconds.min(12),
            loaded_audio_effects: (
                appearance.output.loudnorm,
                if media.network {
                    0
                } else {
                    appearance.output.fade_seconds.min(12)
                },
                None,
            ),
            applied_audio_effects: None,
            playlist: false,
            playlist_cursor: None,
            playlist_scroll: gpui::UniformListScrollHandle::new(),
            neighbor_preview: None,
            neighbor_hover: None,
            catalog_request: None,
            catalog_eof_requested: false,
            section_detection: None,
            chapter_prompt: None,
            chapter_prompt_timer: None,
            panel: None,
            statistics_task: None,
            panel_focus: cx.focus_handle(),
            panel_return_focus: None,
            settings_tab: SettingsTab::default(),
            settings_tabs_focus: cx.focus_handle().tab_stop(true),
            jump_focus: cx.focus_handle().tab_stop(true),
            jump: JumpInput::default(),
            volume_drag: None,
            volume_commit: None,
            volume_focus: cx.focus_handle().tab_stop(true),
            info_osd: None,
            pause_on_video_click: appearance.pause_on_video_click,
            loupe_enabled: appearance.loupe_enabled,
            loupe_zoom: 2.0,
            shortcuts: appearance.shortcuts.map(shortcuts::validate),
            shortcut_layout: None,
            video_press: None,
            smtc: RefCell::new(smtc),
            smtc_media,
            smtc_inputs: Some(smtc_inputs),
            smtc_generation,
            timeline_preview: RefCell::new(timeline_preview),
            _activation: activation,
            _updates: updates,
        }
    }

    fn window_hwnd(window: &Window) -> Option<isize> {
        use raw_window_handle::{HasWindowHandle, RawWindowHandle};
        let handle = HasWindowHandle::window_handle(window).ok()?;
        match handle.as_raw() {
            RawWindowHandle::Win32(handle) => Some(handle.hwnd.get()),
            _ => None,
        }
    }

    fn sync_smtc(&mut self, state: &PlaybackState) {
        let can_previous = self.neighbor(false).is_some();
        let can_next = self.neighbor(true).is_some();
        self.smtc.borrow_mut().observe(
            SmtcObserve::from_state(state, can_previous, can_next),
            Instant::now(),
        );
    }

    fn set_smtc_media(&mut self, media: Option<SmtcMedia>) {
        if self.smtc_media == media {
            return;
        }
        self.smtc_media = media.clone();
        self.smtc_generation.fetch_add(1, Ordering::Relaxed);
        self.smtc.borrow_mut().set_media(media.as_ref());
    }

    pub(super) fn watch_smtc(&mut self, window: &Window, cx: &mut Context<Self>) {
        let Some(inputs) = self.smtc_inputs.take() else {
            return;
        };
        cx.spawn_in(window, async move |player, cx| {
            while let Ok((generation, input)) = inputs.recv().await {
                if player
                    .update_in(cx, |player, window, cx| {
                        if player.smtc_generation.load(Ordering::Relaxed) == generation {
                            player.handle_smtc_input(input, window, cx);
                        }
                    })
                    .is_err()
                {
                    break;
                }
            }
        })
        .detach();
    }

    fn handle_smtc_input(&mut self, input: SmtcInput, window: &mut Window, cx: &mut Context<Self>) {
        let Some(action) = self.smtc.borrow().input(input) else {
            return;
        };
        match action {
            SmtcAction::Play | SmtcAction::Pause => {
                if self.switching || self.session.state().phase != PlaybackPhase::Ready {
                    return;
                }
                self.send(Command::SetPaused(matches!(action, SmtcAction::Pause)));
            }
            SmtcAction::Next => {
                if let Some(index) = self.neighbor(true) {
                    self.open_episode(index, window, cx);
                }
            }
            SmtcAction::Previous => {
                if let Some(index) = self.neighbor(false) {
                    self.open_episode(index, window, cx);
                }
            }
            SmtcAction::Seek(target) => self.finish_seek(target, cx),
        }
    }

    pub fn refresh(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.switching {
            return;
        }
        let state = self.session.state();
        if self.device_recoveries > MAX_DEVICE_RECOVERIES {
            self.sync_smtc(&state);
            return;
        }
        if self.session.device_changed.replace(false) {
            self.recover_device(&state, window, cx);
            return;
        }
        self.sync_smtc(&state);
        if state.phase == PlaybackPhase::Ready && !state.seeking && state.position.is_some() {
            self.gpu_checkpoint = Some(state.clone());
        }
        if self.poll_catalog_queue(&state, window, cx) {
            return;
        }
        if !self.session.render_failed.get() && self.recover_rendition(&state, window, cx) {
            return;
        }
        self.refresh_sections(&state, window, cx);
        self.update_chapter_prompt(&state, window, cx);
        self.sync_audio_effects(&state);
        if self.catalog_episodes().is_none()
            && matches!(self.end_action, EndAction::Pause | EndAction::Next)
            && state.phase == PlaybackPhase::Ready
            && state.eof
            && let Some(next) = self.neighbor(true)
        {
            self.open_episode(next, window, cx);
            return;
        }
        if !self.media_requested
            && self.session.video.borrow().has_frame()
            && state.phase == PlaybackPhase::Ready
        {
            self.media_requested = true;
            self.send(Command::ReadMediaInfo);
            self.load_initial_queue_labels(window, cx);
        }
        if self.subtitle_fetch.is_none()
            && state.phase == PlaybackPhase::Ready
            && let Some(index) = self
                .stream
                .as_ref()
                .and_then(|stream| stream.subtitle_pending)
        {
            self.select_provider_subtitle(index, window, cx);
        }
        cx.notify();
    }

    fn neighbor(&self, next: bool) -> Option<usize> {
        if let Some(episodes) = self
            .stream
            .as_ref()
            .and_then(|stream| stream.episodes.as_ref())
        {
            if self.switching
                || self
                    .stream
                    .as_ref()
                    .is_some_and(|stream| stream.resolving_voice)
            {
                return None;
            }
            return if next {
                let index = episodes.selected + 1;
                (index < episodes.labels.len()).then_some(index)
            } else {
                episodes.selected.checked_sub(1)
            };
        }
        if self.switching || self.queue.open.is_none() {
            return None;
        }
        let index = self.queue.index?;
        if next {
            let next = index + 1;
            (next < self.queue.files.len()).then_some(next)
        } else {
            index.checked_sub(1)
        }
    }

    fn open_episode(&mut self, index: usize, window: &mut Window, cx: &mut Context<Self>) {
        if self
            .stream
            .as_ref()
            .is_some_and(|stream| stream.episodes.is_some())
        {
            self.open_catalog_episode(index, window, cx);
            return;
        }
        if self.switching
            || index >= self.queue.files.len()
            || (Some(index) == self.queue.index && self.session.worker.borrow().is_some())
        {
            return;
        }
        self.switch_episode(Some(index), window, cx);
    }

    fn switch_episode(
        &mut self,
        index: Option<usize>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(open) = self.queue.open.clone() else {
            return;
        };
        self.device_recoveries = 0;
        self.queue.index = index;
        if self.playlist
            && let Some(index) = index
        {
            self.playlist_scroll
                .scroll_to_item(index, gpui::ScrollStrategy::Nearest);
        }
        let path = index.map(|index| self.queue.files[index].clone());
        self.queue.opening_path = path.clone();
        self.title = path
            .as_deref()
            .map_or_else(|| "ИлюхаАниме".into(), |path| self.queue.title(path));
        window.set_window_title(&self.title);
        self.set_smtc_media(
            path.as_deref()
                .map(|path| SmtcMedia::Local(path.to_string_lossy().into_owned())),
        );
        self.replace_session(move || open(path), window, cx);
    }

    fn switch_quality(&mut self, index: usize, window: &mut Window, cx: &mut Context<Self>) {
        let Some(stream) = &mut self.stream else {
            return;
        };
        let resume = self.session.state();
        if self.switching
            || resume.phase != PlaybackPhase::Ready
            || stream.resolving_voice
            || stream.renditions.selected == index
            || index >= stream.renditions.variants.len()
        {
            return;
        }
        stream.recovery = stream_recovery::Recovery::default();
        self.open_rendition(index, resume, window, cx);
    }

    fn select_provider_subtitle(
        &mut self,
        index: usize,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(stream) = &mut self.stream else {
            return;
        };
        let Some(option) = stream.renditions.subtitles.get(index) else {
            return;
        };
        if self.switching || self.session.state().phase != PlaybackPhase::Ready {
            return;
        }
        stream.subtitle_pending = Some(index);
        let load = option.load.clone();
        let loaded = cx.background_executor().spawn(async move { load() });
        self.subtitle_fetch = Some(cx.spawn_in(window, async move |entity, cx| {
            let result = loaded.await;
            let _ = entity.update_in(cx, |player, _, cx| {
                player.subtitle_fetch.take();
                if let Some(stream) = &mut player.stream {
                    stream.subtitle_pending = None;
                }
                match result {
                    Ok(track) => player.send(Command::SelectProviderSubtitle(track)),
                    Err(error) => player.session.report_error(error),
                }
                cx.notify();
            });
        }));
        cx.notify();
    }

    fn cancel_subtitle_request(&mut self) {
        self.subtitle_fetch.take();
        if let Some(stream) = &mut self.stream {
            stream.subtitle_pending = None;
        }
    }

    fn switch_voice(&mut self, index: usize, window: &mut Window, cx: &mut Context<Self>) {
        let Some(stream) = &mut self.stream else {
            return;
        };
        let Some(voices) = &stream.voices else { return };
        let anchor = self.session.state();
        if self.switching
            || stream.resolving_voice
            || voices.selected == Some(index)
            || index >= voices.names.len()
            || anchor.phase != PlaybackPhase::Ready
        {
            return;
        }
        stream.resolving_voice = true;
        let resolve = voices.resolve.clone();
        let current = &stream.renditions;
        let quality = current.variants[current.selected].label.clone();
        let resolved = cx
            .background_executor()
            .spawn(async move { resolve(index, quality) });
        self.voice_request = Some(cx.spawn_in(window, async move |entity, cx| {
            let result = resolved.await;
            let _ = entity.update_in(cx, |player, window, cx| {
                player.voice_request.take();
                let Some(stream) = &mut player.stream else {
                    return;
                };
                stream.resolving_voice = false;
                let renditions = match result {
                    Ok(renditions) => renditions,
                    Err(error) => {
                        player.session.report_error(error);
                        cx.notify();
                        return;
                    }
                };
                let selected = renditions.selected;
                if selected >= renditions.variants.len() {
                    player
                        .session
                        .report_error("Для озвучки нет доступного качества".into());
                    cx.notify();
                    return;
                }
                let mut resume = player.session.state();
                resume.position = resume.position.or(anchor.position);
                resume.paused = resume.paused.or(anchor.paused);
                let preferred_subtitle = resume
                    .provider_subtitle
                    .take()
                    .and_then(|old| renditions.subtitle_index(&old.id, &old.language));
                stream.subtitle_pending = if resume.subtitles == Some(TrackSelection::Off) {
                    None
                } else {
                    preferred_subtitle.or_else(|| renditions.default_subtitle())
                };
                stream.renditions = renditions;
                stream.recovery = stream_recovery::Recovery::default();
                if let Some(voices) = &mut stream.voices {
                    voices.selected = Some(index);
                }
                player.open_rendition(selected, resume, window, cx);
            });
        }));
        cx.notify();
    }

    fn replace_session(
        &mut self,
        prepare: impl FnOnce() -> Result<Option<OpenSession>, String> + Send + 'static,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.timeline_preview.get_mut().close();
        self.gpu_checkpoint = None;
        self.catalog_request.take();
        self.neighbor_hover.take();
        self.neighbor_preview = None;
        self.invalidate_sections();
        self.chapter_prompt_timer.take();
        self.chapter_prompt = None;
        self.subtitle_fetch.take();
        self.smtc_generation.fetch_add(1, Ordering::Relaxed);
        self.smtc.borrow_mut().loading();
        let previous = self.take_worker();
        self.switching = true;
        self.media_requested = false;
        self.applied_audio_effects = None;
        self.playlist_cursor = None;
        if self.panel == Some(Panel::JumpToTime) {
            self.close_panel(window, cx);
        }
        self.seek = None;
        self.chapter_seek = None;
        self.drag = None;
        self.volume_drag = None;
        self.video_press = None;
        self.menu = None;
        self.root_focus.focus(window, cx);
        *self
            .session
            .failure
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner) = None;
        let prepared = cx.background_executor().spawn(async move {
            drop(previous);
            prepare()
        });
        cx.spawn_in(window, async move |entity, cx| {
            let result = prepared.await;
            let _ = entity.update_in(cx, |player, window, cx| {
                player.switching = false;
                if player.queue.opening_target_changed() {
                    if let Ok(Some(session)) = result {
                        // The stale worker has not loaded any media. Join it off the UI thread.
                        cx.background_executor()
                            .spawn(async move { drop(session) })
                            .detach();
                    }
                    player.switch_episode(player.queue.index, window, cx);
                    return;
                }
                match result {
                    Ok(Some(session)) => {
                        player.session = Rc::new(Session::new(session));
                        if player.end_action == EndAction::Repeat {
                            player.send(Command::LoopFile(true));
                        }
                    }
                    result => {
                        *player
                            .session
                            .snapshot
                            .lock()
                            .unwrap_or_else(std::sync::PoisonError::into_inner) = PlaybackState {
                            phase: if result.is_err() {
                                PlaybackPhase::Failed
                            } else {
                                PlaybackPhase::Opening
                            },
                            ..PlaybackState::default()
                        };
                        if let Err(error) = result {
                            player.session.report_error(error);
                        }
                    }
                }
                cx.notify();
            });
        })
        .detach();
        cx.notify();
    }

    fn recover_device(
        &mut self,
        state: &PlaybackState,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.timeline_preview.get_mut().reset(true);
        self.device_recoveries += 1;
        let attempt = self.device_recoveries;
        let resume_refresh = self.refresh_request.take().is_some();
        self.voice_request.take();
        self.catalog_request.take();
        self.catalog_eof_requested = false;
        if let Some(stream) = &mut self.stream {
            stream.resolving_voice = false;
            if resume_refresh {
                stream.recovery = stream_recovery::Recovery::default();
            }
        }
        if attempt > MAX_DEVICE_RECOVERIES {
            let worker = self.take_worker();
            cx.background_executor()
                .spawn(async move { drop(worker) })
                .detach();
            {
                let mut snapshot = self
                    .session
                    .snapshot
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                snapshot.phase = PlaybackPhase::Failed;
                snapshot.seeking = false;
            }
            self.trace_device_phase(PlaybackPhase::Failed, state.clone());
            self.session
                .report_error("Превышено число попыток восстановления GPU".into());
            cx.notify();
            return;
        }
        let (mut media, mut options) = self.session.restart.clone();
        if let crate::Media::Local(path) = &mut media
            && let Some(current) = self.queue.active_path()
        {
            *path = current.to_owned();
        }
        let checkpoint = if state.phase == PlaybackPhase::Ready
            && !state.seeking
            && (state.position.is_some() || state.live)
        {
            Some(state.clone())
        } else {
            self.gpu_checkpoint.take()
        };
        if let Some(mut checkpoint) = checkpoint {
            self.trace_device_phase(PlaybackPhase::Recovering, checkpoint.clone());
            if checkpoint.live {
                checkpoint.position = None;
            }
            options.settings.volume = checkpoint.volume.unwrap_or(options.settings.volume);
            options.settings.muted = checkpoint.muted.unwrap_or(options.settings.muted);
            options.release = None;
            options.resume = Some(checkpoint);
        }
        let open = self.open_media.clone();
        let started = self.session.started;
        let resume = options.resume.clone();
        self.replace_session(move || open(media, options, started).map(Some), window, cx);
        self.gpu_checkpoint = resume;
    }

    fn retry(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let state = self.session.state();
        if self.switching
            || state.phase != PlaybackPhase::Failed
            || self
                .stream
                .as_ref()
                .is_some_and(|stream| stream.resolving_voice)
        {
            return;
        }
        self.device_recoveries = 0;
        self.catalog_eof_requested = false;
        let (mut media, mut options) = self.session.restart.clone();
        if let crate::Media::Local(path) = &mut media
            && let Some(current) = self.queue.active_path()
        {
            if self.queue.open.is_some() && self.gpu_checkpoint.is_none() {
                self.switch_episode(self.queue.index, window, cx);
                return;
            }
            *path = current.to_owned();
        }
        if let Some(stream) = &mut self.stream {
            stream.recovery = stream_recovery::Recovery::default();
        }
        // After failure libmpv can still publish reset properties from the unloaded
        // file. Restore a ready checkpoint or keep the original open options.
        if let Some(mut checkpoint) = self.gpu_checkpoint.clone() {
            if checkpoint.live {
                checkpoint.position = None;
            }
            options.settings.volume = checkpoint.volume.unwrap_or(options.settings.volume);
            options.settings.muted = checkpoint.muted.unwrap_or(options.settings.muted);
            options.release = None;
            options.resume = Some(checkpoint);
        }
        let open = self.open_media.clone();
        let resume = options.resume.clone();
        self.replace_session(
            move || open(media, options, Instant::now()).map(Some),
            window,
            cx,
        );
        self.gpu_checkpoint = resume;
    }

    fn trace_device_phase(&self, phase: PlaybackPhase, mut state: PlaybackState) {
        if self.session.trace.state {
            state.phase = phase;
            println!(
                "state ms={:.3} {state:?}",
                self.session.started.elapsed().as_secs_f64() * 1000.0
            );
        }
    }

    fn move_queue_entry(&mut self, from: usize, to: usize, cx: &mut Context<Self>) {
        if self.switching
            || !move_queue_item(&mut self.queue.files, &mut self.queue.index, from, to)
        {
            return;
        }
        // Queue order changes invalidate both foreground detection and any
        // background prefetch. The next refresh starts work for the new order.
        self.invalidate_sections();
        cx.notify();
    }

    fn remove_queue_entry(&mut self, index: usize, window: &mut Window, cx: &mut Context<Self>) {
        if self.switching || index >= self.queue.files.len() {
            return;
        }
        let current = self.queue.index == Some(index);
        self.queue.remove(index);
        if current {
            self.switch_episode(self.queue.index, window, cx);
        } else {
            self.queue_sections_changed(window, cx);
        }
        cx.notify();
    }

    fn add_queue_files(&mut self, window: &Window, cx: &mut Context<Self>) {
        let Some(services) = &self.queue.services else {
            return;
        };
        if self.queue.adding || self.switching {
            return;
        }
        let pick = Arc::clone(&services.pick_files);
        let directory = self
            .queue
            .index
            .and_then(|index| self.queue.files[index].parent())
            .map(Path::to_owned)
            .unwrap_or_default();
        self.add_files(move || pick(directory), false, window, cx);
    }

    fn add_files(
        &mut self,
        paths: impl FnOnce() -> Vec<PathBuf> + Send + 'static,
        from_drop: bool,
        window: &Window,
        cx: &mut Context<Self>,
    ) {
        let Some(services) = &self.queue.services else {
            return;
        };
        if self.queue.adding || self.switching {
            return;
        }
        self.queue.adding = true;
        let describe = Arc::clone(&services.describe);
        let classify = Arc::clone(&services.classify_drop);
        let session = Rc::downgrade(&self.session);
        let selected = cx.background_executor().spawn(async move {
            let paths = paths();
            let (videos, tracks) = if from_drop {
                collect_dropped_media(paths, classify.as_ref())
            } else {
                (paths, Vec::new())
            };
            let labels = describe(&videos);
            (videos, labels, tracks)
        });
        cx.spawn_in(window, async move |player, cx| {
            let (files, mut labels, tracks) = selected.await;
            let _ = player.update_in(cx, |player, window, cx| {
                player.queue.adding = false;
                if session
                    .upgrade()
                    .is_some_and(|session| Rc::ptr_eq(&session, &player.session))
                    && player.session.state().phase == PlaybackPhase::Ready
                {
                    for (path, subtitle) in tracks.into_iter().take(16) {
                        if let Some(path) = path.to_str() {
                            player.send(Command::AddExternalTrack {
                                file: path.to_owned(),
                                subtitle,
                            });
                        }
                    }
                }
                let old_len = player.queue.files.len();
                player.queue.append_unique(files, &mut labels);
                if player.queue.index.is_none() && !player.queue.files.is_empty() {
                    player.open_episode(0, window, cx);
                } else if player.queue.files.len() != old_len {
                    player.queue_sections_changed(window, cx);
                }
                cx.notify();
            });
        })
        .detach();
        cx.notify();
    }

    fn load_initial_queue_labels(&mut self, window: &Window, cx: &mut Context<Self>) {
        if !std::mem::take(&mut self.queue.initial_labels_pending) {
            return;
        }
        let Some(services) = &self.queue.services else {
            return;
        };
        let describe = Arc::clone(&services.describe);
        let paths = self.queue.files.clone();
        let task = cx
            .background_executor()
            .spawn(async move { describe(&paths) });
        cx.spawn_in(window, async move |player, cx| {
            let mut labels = task.await;
            let _ = player.update_in(cx, |player, window, cx| {
                if let Some(services) = &mut player.queue.services {
                    for path in &player.queue.files {
                        if let Some(label) = labels.remove(path) {
                            services.labels.entry(path.clone()).or_insert(label);
                        }
                    }
                }
                if let Some(index) = player.queue.index {
                    player.title = player.queue.title(&player.queue.files[index]);
                    window.set_window_title(&player.title);
                }
                cx.notify();
            });
        })
        .detach();
    }

    pub(super) fn watch_queue(
        &self,
        updates: QueueUpdates,
        window: &Window,
        cx: &mut Context<Self>,
    ) {
        let Some(services) = &self.queue.services else {
            return;
        };
        let describe = Arc::clone(&services.describe);
        let background = cx.background_executor().clone();
        cx.spawn_in(window, async move |player, cx| {
            while let Ok(changes) = updates.recv().await {
                let describe = Arc::clone(&describe);
                let (changes, labels) = background
                    .spawn(async move {
                        let paths = changes
                            .iter()
                            .filter_map(|change| match change {
                                QueueChange::Add(path) | QueueChange::Rename { to: path, .. } => {
                                    Some(path.clone())
                                }
                                QueueChange::Remove(_) => None,
                            })
                            .collect::<Vec<_>>();
                        let labels = describe(&paths);
                        (changes, labels)
                    })
                    .await;
                if player
                    .update_in(cx, |player, window, cx| {
                        let previous_path = player.queue.active_path().map(PathBuf::from);
                        let replaced = player.queue.apply_changes(changes, labels);
                        if previous_path.as_deref() != player.queue.active_path() {
                            player.timeline_preview.get_mut().reset(false);
                        }
                        if !player.switching && replaced {
                            player.switch_episode(player.queue.index, window, cx);
                        } else {
                            if let Some(path) = player.queue.active_path() {
                                player.title = player.queue.title(path);
                                window.set_window_title(&player.title);
                            }
                            if matches!(player.session.restart.0, crate::Media::Local(_)) {
                                let media = player.queue.active_path().map(|path| {
                                    SmtcMedia::Local(path.to_string_lossy().into_owned())
                                });
                                player.set_smtc_media(media);
                            }
                            player.queue_sections_changed(window, cx);
                        }
                        cx.notify();
                    })
                    .is_err()
                {
                    break;
                }
            }
        })
        .detach();
    }
}

impl Queue {
    fn apply_changes(&mut self, changes: Vec<QueueChange>, mut labels: crate::QueueLabels) -> bool {
        let mut replaced = false;
        for change in changes {
            match change {
                QueueChange::Add(path) => match self.position(&path) {
                    Some(_) => {}
                    None => {
                        if let Some(label) = labels.remove(&path)
                            && let Some(services) = &mut self.services
                        {
                            services.labels.insert(path.clone(), label);
                        }
                        self.files.push(path);
                    }
                },
                QueueChange::Rename { from, to } => {
                    let Some(mut index) = self.position(&from) else {
                        continue;
                    };
                    if let Some(other) = self.position(&to).filter(|other| *other != index) {
                        let destination_active = self.index == Some(other);
                        replaced |= destination_active;
                        self.remove(other);
                        if other < index {
                            index -= 1;
                        }
                        if destination_active {
                            self.index = Some(index);
                        }
                    }
                    self.cards.remove(&self.files[index]);
                    if let Some(services) = &mut self.services {
                        services.labels.remove(&self.files[index]);
                        if let Some(label) = labels.remove(&to) {
                            services.labels.insert(to.clone(), label);
                        }
                    }
                    self.files[index] = to;
                }
                QueueChange::Remove(path) => {
                    if let Some(index) = self.position(&path) {
                        replaced |= self.index == Some(index);
                        self.remove(index);
                    }
                }
            }
        }
        replaced
    }
}

#[cfg(test)]
mod queue_tests {
    use super::*;

    fn queue(files: &[&str], index: usize) -> Queue {
        Queue::new(files.iter().map(PathBuf::from).collect(), index, None, None)
    }

    #[test]
    fn rename_chain_updates_the_pending_target_without_reordering_the_queue() {
        let mut queue = queue(&["a.mkv", "b.mkv", "c.mkv"], 1);
        queue.opening_path = Some("b.mkv".into());
        let rename = |from: &str, to: &str| QueueChange::Rename {
            from: from.into(),
            to: to.into(),
        };
        assert!(!queue.apply_changes(
            vec![
                rename("b.mkv", "temp.mkv"),
                rename("temp.mkv", "final.mkv"),
                rename("b.mkv", "temp.mkv")
            ],
            Default::default(),
        ));
        assert_eq!(queue.active_path(), Some(Path::new("final.mkv")));
        assert!(queue.opening_target_changed());
        assert!(!queue.opening_target_changed());
        assert_eq!(
            queue.files,
            ["a.mkv", "final.mkv", "c.mkv"].map(PathBuf::from)
        );
    }

    #[test]
    fn consecutive_removals_select_the_remaining_neighbor_and_keep_explicit_files() {
        let mut queue = queue(&["a.mkv", "b.mkv", "c.mkv", "other/d.mkv"], 1);
        queue.opening_path = Some("b.mkv".into());
        assert!(
            queue.apply_changes(
                ["b.mkv", "b.mkv", "c.mkv"]
                    .into_iter()
                    .map(|path| QueueChange::Remove(path.into()))
                    .collect(),
                Default::default(),
            )
        );
        assert!(queue.opening_target_changed());
        assert_eq!(queue.index, Some(1));
        assert_eq!(queue.active_path(), Some(Path::new("other/d.mkv")));
    }

    #[test]
    fn removing_the_only_file_invalidates_an_in_flight_open() {
        let mut queue = queue(&["a.mkv"], 0);
        queue.opening_path = Some("a.mkv".into());
        assert!(queue.apply_changes(
            vec![QueueChange::Remove("a.mkv".into())],
            Default::default()
        ));
        assert!(queue.opening_target_changed());
        assert_eq!(queue.active_path(), None);
    }

    #[test]
    fn reorder_keeps_the_active_episode_and_path_keyed_data() {
        let mut queue = queue(&["a.mkv", "b.mkv", "c.mkv", "d.mkv"], 1);
        queue.cards.insert(
            PathBuf::from("b.mkv"),
            Some(QueueCard {
                image: PathBuf::from("b.jpg"),
                duration: 36.0,
            }),
        );
        let active = queue.active_path().unwrap().to_owned();
        assert!(move_queue_item(&mut queue.files, &mut queue.index, 3, 0));
        assert_eq!(
            queue.files,
            ["d.mkv", "a.mkv", "b.mkv", "c.mkv"].map(PathBuf::from)
        );
        assert_eq!(queue.index, Some(2));
        assert_eq!(queue.active_path(), Some(active.as_path()));
        assert!(queue.cards.contains_key(Path::new("b.mkv")));
        assert!(!move_queue_item(&mut queue.files, &mut queue.index, 1, 1));
        assert!(!move_queue_item(&mut queue.files, &mut queue.index, 4, 0));
    }

    #[test]
    fn drop_append_keeps_the_current_episode_and_skips_duplicates() {
        let mut queue = queue(&["a.mkv", "b.mkv"], 1);
        let mut labels = Default::default();
        let added = queue.append_unique(
            ["b.mkv", "c.mkv", "c.mkv", "d.mkv"].map(PathBuf::from),
            &mut labels,
        );
        assert_eq!(added, 2);
        assert_eq!(
            queue.files,
            ["a.mkv", "b.mkv", "c.mkv", "d.mkv"].map(PathBuf::from)
        );
        assert_eq!(queue.index, Some(1));
        assert_eq!(queue.active_path(), Some(Path::new("b.mkv")));
    }

    #[test]
    fn drop_append_into_an_empty_queue_leaves_initial_open_to_the_caller() {
        let mut queue = Queue::new(Vec::new(), 0, None, None);
        let mut labels = Default::default();
        let added = queue.append_unique(["a.mkv", "b.mkv"].map(PathBuf::from), &mut labels);
        assert_eq!(added, 2);
        assert_eq!(queue.index, None);
        assert!(queue.index.is_none() && !queue.files.is_empty());
    }

    #[test]
    fn drop_filter_keeps_supported_media_and_skips_invalid_entries() {
        let root =
            std::env::temp_dir().join(format!("iluha-player-drop-filter-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let files = [
            root.join("a.mkv"),
            root.join("b.mp4"),
            root.join("c.mp3"),
            root.join("d.srt"),
            root.join("e.txt"),
        ];
        for file in &files {
            std::fs::write(file, b"fixture").unwrap();
        }
        let classify = |path: &Path| -> Option<crate::DropMedia> {
            match path
                .extension()
                .and_then(|ext| ext.to_str())
                .map(|ext| ext.to_ascii_lowercase())
                .as_deref()
            {
                Some("mkv") | Some("mp4") => Some(crate::DropMedia::Video),
                Some("mp3") => Some(crate::DropMedia::Audio),
                Some("srt") => Some(crate::DropMedia::Subtitle),
                _ => None,
            }
        };
        let (videos, tracks) = collect_dropped_media(
            [
                files[0].clone(),
                PathBuf::from("relative.mp4"),
                root.join("missing.mkv"),
                files[4].clone(),
                files[1].clone(),
                files[2].clone(),
                files[3].clone(),
            ],
            &classify,
        );
        assert_eq!(videos, vec![files[0].clone(), files[1].clone()]);
        assert_eq!(
            tracks,
            vec![(files[2].clone(), false), (files[3].clone(), true)]
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn clock_formats_hour_and_multi_hour_values() {
        assert_eq!(clock(59), "0:59");
        assert_eq!(clock(3_600), "1:00:00");
        assert_eq!(clock(99 * 3_600 + 59 * 60 + 59), "99:59:59");
        assert_eq!(clock(123 * 3_600 + 59 * 60 + 59), "123:59:59");
    }
}

impl Player {
    fn request_queue_card(&mut self, range: std::ops::Range<usize>, cx: &mut Context<Self>) {
        let Some(services) = &self.queue.services else {
            return;
        };
        if self.queue.loading_card {
            return;
        }
        let Some(path) = self.queue.files[range]
            .iter()
            .find(|path| !self.queue.cards.contains_key(*path))
            .cloned()
        else {
            return;
        };
        let load = Arc::clone(&services.card);
        self.queue.loading_card = true;
        let target = path.clone();
        let card = cx.background_executor().spawn(async move { load(target) });
        cx.spawn(async move |player, cx| {
            let card = card.await;
            let _ = player.update(cx, |player, cx| {
                player.queue.loading_card = false;
                if player.queue.files.contains(&path) {
                    player.queue.cards.insert(path, card);
                }
                if let Some((next, _)) = player.neighbor_preview
                    && let Some(index) = player.neighbor(next)
                {
                    player.request_queue_card(index..index + 1, cx);
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn hover_neighbor(
        &mut self,
        next: bool,
        hovered: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if !hovered
            && self
                .neighbor_hover
                .as_ref()
                .is_some_and(|(direction, _)| *direction != next)
        {
            return;
        }
        self.neighbor_hover.take();
        self.neighbor_preview = None;
        if hovered && self.neighbor(next).is_some() && self.queue.services.is_some() {
            let x = window.mouse_position().x;
            let delay = cx.background_executor().timer(Duration::from_millis(150));
            self.neighbor_hover = Some((
                next,
                cx.spawn_in(window, async move |player, cx| {
                    delay.await;
                    let _ = player.update_in(cx, |player, _, cx| {
                        if let Some(index) = player.neighbor(next) {
                            player.neighbor_preview = Some((next, x));
                            player.request_queue_card(index..index + 1, cx);
                            cx.notify();
                        }
                    });
                }),
            ));
        }
        cx.notify();
    }

    fn update_chapter_prompt(
        &mut self,
        state: &PlaybackState,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let target = state
            .position
            .zip(state.duration_seconds)
            .zip(state.media_info.as_ref())
            .filter(|_| state.phase == PlaybackPhase::Ready && !state.live && !state.eof)
            .and_then(|((position, duration), info)| {
                self.skip_target(&info.chapters, position.seconds, duration)
                    .map(|(source, end, offer_next)| (source, end, offer_next, position.seconds))
            });
        let Some((source, end, offer_next, position)) = target else {
            self.chapter_prompt_timer.take();
            self.chapter_prompt = None;
            return;
        };
        if let Some(prompt) = &mut self.chapter_prompt
            && prompt.source == source
            && prompt.last_position - position <= 2.0
        {
            prompt.last_position = position;
            return;
        }
        self.chapter_prompt = Some(ChapterPrompt {
            source,
            last_position: position,
            shown: Instant::now(),
            end,
            offer_next,
        });
        let timer = cx.background_executor().timer(Duration::from_secs(8));
        self.chapter_prompt_timer = Some(cx.spawn_in(window, async move |player, cx| {
            timer.await;
            let _ = player.update_in(cx, |_, _, cx| cx.notify());
        }));
    }

    fn send(&self, command: Command) {
        if let Err(error) = self.session.send(command) {
            self.session.report_error(error);
        }
    }

    fn position(&mut self, state: &PlaybackState, total: f64, now: Instant) -> f64 {
        if let Some(drag) = &self.drag {
            return drag.seconds;
        }
        if let Some(seek) = self.seek {
            let expired = now.duration_since(seek.at) >= Duration::from_secs(2);
            let arrived = !state.seeking
                && state.position.is_some_and(|position| {
                    position.observed_at >= seek.at
                        && (position.seconds - seek.target).abs() <= 0.12
                });
            if !expired && !arrived {
                return seek.target;
            }
            self.seek = None;
        }
        let position = state.position.map_or(0.0, |sample| {
            let elapsed = if state.paused == Some(false) && !state.seeking && !state.buffering {
                now.saturating_duration_since(sample.observed_at)
                    .min(Duration::from_millis(250))
                    .as_secs_f64()
            } else {
                0.0
            };
            sample.seconds + elapsed * state.speed.unwrap_or(1.0)
        });
        if state.live {
            return position;
        }
        position.clamp(0.0, total)
    }

    fn finish_seek(&mut self, target: f64, cx: &mut Context<Self>) {
        self.chapter_seek = None;
        let state = self.session.state();
        let Some(range) = state
            .seek_window()
            .filter(|_| state.phase == PlaybackPhase::Ready)
        else {
            return;
        };
        let target = target.clamp(range.start, range.end);
        if let Err(error) = self.session.seek(Seek::Configured(target)) {
            self.session.report_error(error);
        }
        self.seek = Some(PendingSeek {
            target,
            at: Instant::now(),
        });
        cx.notify();
    }

    fn seek_chapter(&mut self, marker: f64, cx: &mut Context<Self>) {
        let state = self.session.state();
        if state.live || state.phase != PlaybackPhase::Ready {
            return;
        }
        let Some(range) = state.seek_window() else {
            return;
        };
        let target = (marker + f64::from(self.chapter_offset)).clamp(range.start, range.end);
        self.finish_seek(target, cx);
        self.chapter_seek = Some((marker, target));
    }

    fn chapter_position(&self, position: f64) -> f64 {
        // With a negative offset, rapid consecutive chapter actions should
        // advance from the selected chapter even while the clock precedes it.
        self.chapter_seek.map_or(position, |(marker, target)| {
            if self.seek.is_some_and(|seek| seek.target == target)
                || (position >= target - 0.12 && position < marker)
            {
                marker
            } else {
                position
            }
        })
    }

    fn set_chapter_offset(&mut self, seconds: i8, cx: &mut Context<Self>) {
        self.chapter_offset = seconds.clamp(-10, 10);
        self.chapter_seek = None;
        self.update_controls(|controls| controls.chapter_offset = Some(self.chapter_offset));
        cx.notify();
    }

    fn fade_out_duration(&self, state: &PlaybackState) -> Option<f64> {
        (self.end_action == EndAction::Next && self.neighbor(true).is_some())
            .then_some(state.duration_seconds)
            .flatten()
            .filter(|duration| *duration > 0.0)
    }

    fn sync_audio_effects(&mut self, state: &PlaybackState) {
        if state.phase != PlaybackPhase::Ready || self.switching {
            return;
        }
        let seconds = if state.live { 0 } else { self.fade_seconds };
        let end = (seconds > 0)
            .then(|| self.fade_out_duration(state))
            .flatten();
        let wanted = (
            self.loudnorm,
            seconds,
            end.map(|value| (value * 1000.0).round() / 1000.0),
        );
        if self
            .applied_audio_effects
            .unwrap_or(self.loaded_audio_effects)
            != wanted
            && self
                .session
                .send(Command::AudioEffects {
                    loudnorm: wanted.0,
                    fade_seconds: wanted.1,
                    fade_out: wanted.2,
                })
                .is_ok()
        {
            self.applied_audio_effects = Some(wanted);
        }
    }

    fn set_audio_effects(&mut self, loudnorm: bool, fade_seconds: u8, cx: &mut Context<Self>) {
        self.loudnorm = loudnorm;
        self.fade_seconds = fade_seconds.min(12);
        self.update_controls(|controls| {
            controls.loudnorm = Some(self.loudnorm);
            controls.fade_seconds = Some(self.fade_seconds);
        });
        self.sync_audio_effects(&self.session.state());
        cx.notify();
    }

    fn video_fade(&self, state: &PlaybackState, clock: f64, window: &Window) -> Option<Div> {
        if self.fade_seconds == 0
            || state.live
            || state.paused != Some(false)
            || state.phase != PlaybackPhase::Ready
        {
            return None;
        }
        let fade = f64::from(self.fade_seconds);
        let fade_in = (1.0 - clock / fade).clamp(0.0, 1.0);
        let fade_out = self.fade_out_duration(state).map_or(0.0, |end| {
            (1.0 - (end - clock) / end.min(fade)).clamp(0.0, 1.0)
        });
        let opacity = 1.0 - (1.0 - fade_in) * (1.0 - fade_out);
        let inset = self.video_inset(window);
        (opacity > 0.0).then(|| {
            div()
                .absolute()
                .left(inset)
                .right(px(self.video_right(window)) + inset)
                .top(px(if self.chrome_overlays_video(window) {
                    0.0
                } else {
                    self.top(window) + f32::from(inset)
                }))
                .bottom(px(if self.chrome_overlays_video(window) {
                    0.0
                } else {
                    self.bottom(window) + f32::from(inset)
                }))
                .bg(rgb(BLACK).opacity(opacity as f32))
        })
    }

    fn change_volume(&mut self, up: bool) {
        self.send(if up {
            Command::VolumeUp
        } else {
            Command::VolumeDown
        });
        self.unmute_for_volume();
    }

    fn set_volume(&self, value: f64) {
        self.send(Command::Volume(value));
        self.unmute_for_volume();
    }

    fn unmute_for_volume(&self) {
        if self.session.state().muted == Some(true) {
            self.send(Command::SetMuted(false));
        }
    }

    fn show_info(&mut self, window: &Window, cx: &mut Context<Self>) {
        let timer = cx.background_executor().timer(Duration::from_secs(2));
        self.info_osd = Some(cx.spawn_in(window, async move |player, cx| {
            timer.await;
            let _ = player.update_in(cx, |player, _, cx| {
                player.info_osd = None;
                cx.notify();
            });
        }));
        cx.notify();
    }

    fn info_overlay(&self, state: &PlaybackState, window: &Window) -> gpui::Stateful<Div> {
        let row = |label: &'static str, value: String| {
            div()
                .id(label)
                .role(gpui::Role::Label)
                .aria_label(format!("{label}: {value}"))
                .flex()
                .gap(px(4.0))
                .items_baseline()
                .child(
                    div()
                        .flex_shrink_0()
                        .text_size(px(12.0))
                        .text_color(rgb(0x595959))
                        .child(format!("{label}:")),
                )
                .child(
                    div()
                        .min_w_0()
                        .font_weight(gpui::FontWeight::BOLD)
                        .text_size(px(14.0))
                        .child(value),
                )
        };
        let selected = |kind, selection| {
            state
                .media_info
                .iter()
                .flat_map(|info| &info.tracks)
                .find(|track| {
                    track.kind == kind
                        && match selection {
                            Some(TrackSelection::Id(id)) => track.id == id,
                            Some(TrackSelection::Off) => false,
                            _ => track.selected,
                        }
                })
                .map(|track| {
                    let (label, language) = track_label(track);
                    if language.is_empty() {
                        label
                    } else {
                        format!("{label} - {language}")
                    }
                })
        };
        let offset = |value: Option<f64>| {
            value
                .filter(|value| value.abs() >= 0.0005)
                .map(|value| format!("{value:+.2} с"))
        };
        div()
            .id("player-info-overlay")
            .role(gpui::Role::Group)
            .accessibility_id("player-info-overlay")
            .aria_label("Информация о воспроизведении")
            .absolute()
            .right(px(16.0))
            .top(px(self.top(window) + 16.0))
            .min_w(px(192.0).min((window.viewport_size().width - px(32.0)).max(px(0.0))))
            .max_w((window.viewport_size().width - px(32.0)).max(px(0.0)))
            .bg(rgb(SURFACE).opacity(0.95))
            .text_color(rgb(BLACK))
            .p(px(10.0))
            .flex()
            .flex_col()
            .gap(px(2.0))
            .child(chrome::bevel(SHADOW, BEVEL_LIGHT, 2.0))
            .children(selected(TrackKind::Audio, state.audio).map(|value| row("Аудио", value)))
            .children(selected(TrackKind::Sub, state.subtitles).map(|value| row("Субтитры", value)))
            .children(offset(state.audio_delay).map(|value| row("Смещение аудио", value)))
            .children(offset(state.subtitle_delay).map(|value| row("Смещение субтитров", value)))
            .child(row("Скорость", format!("{}×", state.speed.unwrap_or(1.0))))
            .child(row(
                "Поверх всех",
                if self.always_on_top {
                    "Вкл."
                } else {
                    "Выкл."
                }
                .into(),
            ))
    }

    fn open_menu(
        &mut self,
        at: Point<Pixels>,
        keyboard: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let size = window.viewport_size();
        let width = px(MENU_WIDTH).min(size.width / 2.0);
        let max_x = (size.width - width).max(px(0.0));
        let state = self.session.state();
        let height = self.menu_root_height(&state).min(size.height);
        let max_y = size.height - height;
        let top = if !keyboard && at.y > max_y && at.y >= height {
            at.y - height
        } else {
            at.y.clamp(px(0.0), max_y)
        };
        if state.phase == PlaybackPhase::Ready {
            self.send(Command::ReadMediaInfo);
        }
        self.menu = Some(Menu {
            at: point(at.x.clamp(px(0.0), max_x), top),
            pointer_origin: (!keyboard).then_some(at),
            root: if keyboard { 0 } else { NO_MENU_ROW },
            root_row: 0,
            child: None,
            submenu_open: false,
            select: None,
            width,
            viewport_width: size.width,
            viewport_height: size.height,
        });
        self.menu_root_scroll = gpui::ScrollHandle::new();
        self.menu_child_scroll = gpui::ScrollHandle::new();
        self.root_focus.focus(window, cx);
        cx.notify();
    }

    fn open_select(
        &mut self,
        root: usize,
        trigger: SelectTrigger,
        window: &Window,
        cx: &mut Context<Self>,
    ) {
        let items = self.menu_items(root, &self.session.state());
        if items.is_empty() {
            return;
        }
        let selected = items.iter().position(|item| item.checked).unwrap_or(0);
        let size = window.viewport_size();
        let width = trigger.bounds.size.width.min(size.width);
        self.menu = Some(Menu {
            at: point(
                trigger.bounds.left().clamp(px(0.0), size.width - width),
                px(0.0),
            ),
            pointer_origin: None,
            root,
            root_row: 0,
            child: Some(selected),
            submenu_open: false,
            select: Some(trigger),
            width,
            viewport_width: size.width,
            viewport_height: size.height,
        });
        self.menu_child_scroll = gpui::ScrollHandle::new();
        self.menu_child_scroll.scroll_to_item(selected);
        cx.notify();
    }

    fn select_is_open(&self, id: &'static str) -> bool {
        self.menu
            .and_then(|menu| menu.select)
            .is_some_and(|select| select.id == id)
    }

    fn close_select(&mut self, id: &'static str, cx: &mut Context<Self>) {
        if self.select_is_open(id) {
            self.menu = None;
            cx.notify();
        }
    }

    fn menu_items(&self, root: usize, state: &PlaybackState) -> Vec<MenuItem> {
        if root == NO_MENU_ROW {
            return Vec::new();
        }
        if root == STREAM_BUFFER {
            return [StreamBuffer::Standard, StreamBuffer::Extended]
                .into_iter()
                .map(|buffer| MenuItem {
                    label: format!("{} с", buffer.seconds()),
                    hint: "",
                    checked: self.stream_buffer == buffer,
                    action: Action::StreamBuffer(buffer),
                })
                .collect();
        }
        if root == PROFILE {
            return [
                PlaybackProfile::Basic,
                PlaybackProfile::Speed,
                PlaybackProfile::Quality,
            ]
            .into_iter()
            .map(|profile| MenuItem {
                label: profile_label(profile).into(),
                hint: "",
                checked: self.profile == profile,
                action: Action::Profile(profile),
            })
            .collect();
        }
        if root == RADIO_QUALITY {
            return state
                .radio_renditions
                .iter()
                .flat_map(|items| items.iter())
                .map(|item| MenuItem {
                    label: format!("{} кбит/с", item.bitrate),
                    hint: "",
                    checked: item.selected,
                    action: Action::RadioQuality(item.index),
                })
                .collect();
        }
        if let (QUALITY, Some(stream)) = (root, &self.stream) {
            return stream
                .renditions
                .variants
                .iter()
                .enumerate()
                .map(|(index, variant)| MenuItem {
                    label: variant.label.clone(),
                    hint: "",
                    checked: index == stream.renditions.selected,
                    action: Action::Quality(index),
                })
                .collect();
        }
        if root == VOICES
            && let Some(voices) = self
                .stream
                .as_ref()
                .and_then(|stream| stream.voices.as_ref())
        {
            return voices
                .names
                .iter()
                .enumerate()
                .map(|(index, name)| MenuItem {
                    label: name.clone(),
                    hint: "",
                    checked: voices.selected == Some(index),
                    action: Action::Voice(index),
                })
                .collect();
        }
        let mut items = submenu(root, state, self.view, self.end_action);
        if root == 1
            && let Some(stream) = &self.stream
            && !stream.renditions.subtitles.is_empty()
        {
            if matches!(
                items.first().map(|item| item.action),
                Some(Action::SelectTrack(TrackKind::Sub, None))
            ) {
                items.remove(0);
            }
            items.extend(
                stream
                    .renditions
                    .subtitles
                    .iter()
                    .enumerate()
                    .map(|(index, option)| MenuItem {
                        label: option.label.clone(),
                        hint: "",
                        checked: state
                            .provider_subtitle
                            .as_ref()
                            .is_some_and(|selected| selected.id == option.id),
                        action: Action::ProviderSubtitle(index),
                    }),
            );
            items.insert(
                0,
                MenuItem {
                    label: "Выкл.".into(),
                    hint: "",
                    checked: state.subtitles == Some(TrackSelection::Off),
                    action: Action::SelectTrack(TrackKind::Sub, None),
                },
            );
        }
        items
    }

    fn menu_roots(
        &self,
        state: &PlaybackState,
    ) -> impl Iterator<Item = (usize, (&'static str, &'static str))> {
        let voices = self
            .stream
            .as_ref()
            .is_some_and(|stream| stream.voices.is_some());
        let quality = self.stream.is_some();
        let radio = state
            .radio_renditions
            .as_ref()
            .is_some_and(|items| !items.is_empty());
        let has_track = |kind| {
            state.media_info.iter().any(|info| {
                info.tracks
                    .iter()
                    .any(|track| track.kind == kind && !track.provider)
            })
        };
        let audio = has_track(TrackKind::Audio);
        let subtitles = has_track(TrackKind::Sub)
            || self
                .stream
                .as_ref()
                .is_some_and(|stream| !stream.renditions.subtitles.is_empty());
        MENU_ITEMS
            .into_iter()
            .enumerate()
            .filter(move |(id, _)| match *id {
                1 => subtitles,
                2 => audio,
                VOICES => voices,
                QUALITY => quality,
                RADIO_QUALITY => radio,
                _ => true,
            })
    }

    fn menu_root_height(&self, state: &PlaybackState) -> Pixels {
        px(8.0 + self.menu_roots(state).count() as f32 * MENU_ROW_HEIGHT)
    }

    fn root_action(index: usize) -> Option<Action> {
        match index {
            FULLSCREEN => Some(Action::Fullscreen),
            PLAYLIST => Some(Action::Playlist),
            SETTINGS => Some(Action::Panel(Panel::Settings)),
            SHORTCUTS => Some(Action::Panel(Panel::Shortcuts)),
            TOPMOST => Some(Action::Topmost),
            _ => None,
        }
    }

    fn loupe_active(&self, at: Point<Pixels>, window: &Window) -> bool {
        let modifiers = window.modifiers();
        self.loupe_enabled
            && modifiers.alt
            && !modifiers.control
            && !modifiers.shift
            && !modifiers.platform
            && window.is_window_active()
            && self.menu.is_none()
            && self.panel.is_none()
            && !self.switching
            && self.in_video(at, window)
            && self.session.video.borrow().has_frame()
    }

    fn loupe(&self, window: &Window) -> Option<Div> {
        let at = window.mouse_position();
        if !self.loupe_active(at, window) {
            return None;
        }
        let inset = self.video_inset(window);
        let overlay = self.chrome_overlays_video(window);
        let top = px(if overlay { 0.0 } else { self.top(window) }) + inset;
        let bottom = px(if overlay { 0.0 } else { self.bottom(window) }) + inset;
        let width = window.viewport_size().width - px(self.video_right(window)) - inset * 2.0;
        let height = window.viewport_size().height - top - bottom;
        let size = px(176.0).min(width).min(height);
        if size <= px(0.0) {
            return None;
        }
        let half = size / 2.0;
        let zoom = self.loupe_zoom;
        let radius = half / zoom;
        let sample_x = (at.x - inset).clamp(radius, width - radius);
        let sample_y = (at.y - top).clamp(radius, height - radius);
        let session = self.session.clone();
        Some(
            div()
                .absolute()
                .left(inset + (at.x - inset - half).clamp(px(0.0), width - size))
                .top(top + (at.y - top - half).clamp(px(0.0), height - size))
                .w(size)
                .h(size)
                .overflow_hidden()
                .border_1()
                .border_color(rgb(WHITE))
                .child(
                    gpu_canvas(move |gpu| session.video.borrow().paint_loupe(gpu))
                        .absolute()
                        .left(half - sample_x * zoom)
                        .top(half - sample_y * zoom)
                        .w(width * zoom)
                        .h(height * zoom),
                ),
        )
    }

    fn in_video(&self, point: Point<Pixels>, window: &Window) -> bool {
        let inset = self.video_inset(window);
        point.x >= inset
            && point.y >= px(self.top(window)) + inset
            && point.y < window.viewport_size().height - px(self.bottom(window)) - inset
            && point.x < window.viewport_size().width - px(self.video_right(window)) - inset
    }

    fn sync_minimal_cursor(&mut self, window: &Window) {
        use windows::Win32::{
            Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM},
            UI::{
                Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
                WindowsAndMessaging::{
                    GetCursorPos, GetForegroundWindow, HTCLIENT, IDC_ARROW, LoadCursorW, SetCursor,
                    WM_MOUSEMOVE, WM_NCDESTROY, WM_SETCURSOR, WindowFromPoint,
                },
            },
        };

        fn cursor_over(hwnd: HWND) -> bool {
            let mut point = POINT::default();
            // Screen coordinates are required by WindowFromPoint.
            unsafe { GetCursorPos(&mut point).is_ok() && WindowFromPoint(point) == hwnd }
        }

        unsafe extern "system" fn cursor_proc(
            hwnd: HWND,
            message: u32,
            wparam: WPARAM,
            lparam: LPARAM,
            id: usize,
            _: usize,
        ) -> LRESULT {
            // The subclass is installed and removed on the GPUI window thread.
            unsafe {
                if message == WM_NCDESTROY {
                    let _ = RemoveWindowSubclass(hwnd, Some(cursor_proc), id);
                }
                if message == WM_SETCURSOR
                    && lparam.0 as u16 == HTCLIENT as u16
                    && GetForegroundWindow() == hwnd
                {
                    SetCursor(None);
                    return LRESULT(1);
                }
                let result = DefSubclassProc(hwnd, message, wparam, lparam);
                if message == WM_MOUSEMOVE && GetForegroundWindow() == hwnd && cursor_over(hwnd) {
                    SetCursor(None);
                }
                result
            }
        }

        let hidden = self.view == ViewMode::Minimal
            && self.menu.is_none()
            && self.panel.is_none()
            && !self.playlist
            && self.session.state().phase == PlaybackPhase::Ready;
        if hidden == self.minimal_cursor_hidden {
            return;
        }
        let Some(hwnd) = Self::window_hwnd(window).map(|handle| HWND(handle as _)) else {
            return;
        };
        // The raw handle belongs to this window and its UI thread owns both calls.
        unsafe {
            if hidden {
                self.minimal_cursor_hidden =
                    SetWindowSubclass(hwnd, Some(cursor_proc), 1, 0).as_bool();
                if self.minimal_cursor_hidden && GetForegroundWindow() == hwnd && cursor_over(hwnd)
                {
                    SetCursor(None);
                }
            } else if RemoveWindowSubclass(hwnd, Some(cursor_proc), 1).as_bool() {
                self.minimal_cursor_hidden = false;
                if GetForegroundWindow() == hwnd
                    && cursor_over(hwnd)
                    && let Ok(cursor) = LoadCursorW(None, IDC_ARROW)
                {
                    SetCursor(Some(cursor));
                }
            }
        }
    }

    fn activate(&mut self, action: Action, window: &mut Window, cx: &mut Context<Self>) {
        self.menu = None;
        if matches!(
            action,
            Action::Playback | Action::Frame(_) | Action::SelectSpeed(_) | Action::SelectTrack(..)
        ) && (self.switching || self.session.state().phase != PlaybackPhase::Ready)
        {
            cx.notify();
            return;
        }
        if matches!(
            action,
            Action::SelectSpeed(_)
                | Action::SelectTrack(..)
                | Action::ProviderSubtitle(_)
                | Action::Topmost
        ) {
            self.show_info(window, cx);
        }
        match action {
            Action::Playback => {
                let state = self.session.state();
                self.send(Command::SetPaused(!state.eof && state.paused != Some(true)));
            }
            Action::Retry => self.retry(window, cx),
            Action::Replay => {
                self.root_focus.focus(window, cx);
                self.send(Command::SetPaused(false));
            }
            Action::Close => {
                self.video_press = None;
                self.drag = None;
                self.close(window);
                window.remove_window();
                return;
            }
            Action::Frame(forward) => {
                if !self.session.state().live {
                    self.send(Command::FrameStep(forward));
                }
            }
            Action::SelectSpeed(speed) => self.send(Command::Speed(speed)),
            Action::StreamBuffer(buffer) => {
                if self.network && self.stream_buffer != buffer {
                    if self.session.worker.borrow().is_some()
                        && let Err(error) = self.session.send(Command::StreamBuffer(buffer))
                    {
                        self.session.report_error(error);
                        cx.notify();
                        return;
                    }
                    self.stream_buffer = buffer;
                    self.update_controls(|controls| controls.stream_buffer = Some(buffer));
                }
            }
            Action::Profile(profile) => {
                if !self.network && profile != self.profile {
                    if self.session.worker.borrow().is_some()
                        && let Err(error) = self.session.send(Command::PlaybackProfile(profile))
                    {
                        self.session.report_error(error);
                        cx.notify();
                        return;
                    }
                    self.profile = profile;
                    self.update_controls(|controls| controls.profile = Some(profile));
                }
            }
            Action::SelectTrack(kind, id) => {
                if kind == TrackKind::Sub {
                    self.cancel_subtitle_request();
                }
                self.send(Command::SelectTrack(kind, id));
            }
            Action::ProviderSubtitle(index) => self.select_provider_subtitle(index, window, cx),
            Action::Quality(index) => self.switch_quality(index, window, cx),
            Action::RadioQuality(index) => self.send(Command::RadioQuality(index)),
            Action::Voice(index) => self.switch_voice(index, window, cx),
            Action::Seek(target) => self.finish_seek(target, cx),
            Action::SeekChapter(marker) => self.seek_chapter(marker, cx),
            Action::End(action) => {
                if self.session.state().live {
                    return;
                }
                self.end_action = action;
                self.sync_audio_effects(&self.session.state());
                self.update_controls(|controls| controls.eof = Some(action));
                if self.session.worker.borrow().is_some() {
                    self.send(Command::LoopFile(action == EndAction::Repeat));
                }
            }
            Action::Episode(index) => self.open_episode(index, window, cx),
            Action::View(view) => {
                self.view = view;
                self.update_controls(|controls| controls.view = Some(view));
                self.drag = None;
                if self.panel.is_none() {
                    self.root_focus.focus(window, cx);
                }
            }
            Action::Playlist => {
                if self.network && self.catalog_episodes().is_none() {
                    return;
                }
                self.playlist = !self.playlist;
                self.playlist_cursor = None;
                if self.playlist
                    && let Some(index) = self.playlist_position()
                {
                    self.playlist_scroll
                        .scroll_to_item(index, gpui::ScrollStrategy::Nearest);
                }
            }
            Action::Panel(panel) => {
                if self.panel == Some(panel) {
                    self.close_panel(window, cx);
                    return;
                }
                if panel == Panel::JumpToTime {
                    self.jump = JumpInput::default();
                }
                self.panel_return_focus = window.focused(cx);
                self.panel = Some(panel);
                self.settings_tab = SettingsTab::default();
                self.statistics_task.take();
                if panel == Panel::StreamStatistics {
                    self.poll_stream_statistics(window, cx);
                }
                if panel == Panel::Settings {
                    self.settings_tabs_focus.focus(window, cx);
                } else if panel == Panel::JumpToTime {
                    self.jump_focus.focus(window, cx);
                } else {
                    self.panel_focus.focus(window, cx);
                }
            }
            Action::Fullscreen => {
                if self.panel.is_none() {
                    self.root_focus.focus(window, cx);
                }
                if window.is_fullscreen() {
                    self.fullscreen_auto_hide = false;
                }
                window.toggle_fullscreen();
                self.show_bars(window, cx);
            }
            Action::Cinema => {
                self.cinema = !self.cinema;
                self.show_bars(window, cx);
            }
            Action::Topmost => {
                let topmost = !self.always_on_top;
                if Self::apply_topmost(window, topmost) {
                    self.always_on_top = topmost;
                    self.update_controls(|controls| controls.always_on_top = Some(topmost));
                }
            }
        }
        cx.notify();
    }

    fn set_auto_hide(&mut self, enabled: bool, window: &Window, cx: &mut Context<Self>) {
        self.auto_hide = enabled;
        self.fullscreen_auto_hide = false;
        self.update_controls(|controls| controls.auto_hide = Some(enabled));
        self.show_bars(window, cx);
    }

    fn chrome_overlays_video(&self, window: &Window) -> bool {
        self.view == ViewMode::Normal && (self.cinema || window.is_fullscreen())
    }

    fn bars_hidden(&self, window: &Window, cx: &Context<Self>) -> bool {
        let mouse = window.mouse_position();
        self.chrome_overlays_video(window)
            && (self.auto_hide || self.fullscreen_auto_hide)
            && self.bars_activity.elapsed() >= Duration::from_secs(3)
            && mouse.y >= px(self.top(window))
            && mouse.y < window.viewport_size().height - px(self.bottom(window))
            && self.panel.is_none()
            && self.menu.is_none()
            && !self.playlist
            && self.drag.is_none()
            && self.volume_drag.is_none()
            && window
                .focused(cx)
                .is_none_or(|focus| focus == self.root_focus)
    }

    fn show_bars(&mut self, window: &Window, cx: &mut Context<Self>) {
        let was_hidden = self.bars_activity.elapsed() >= Duration::from_secs(3);
        self.bars_activity = Instant::now();
        if was_hidden {
            cx.notify();
        }
        if !(self.auto_hide || self.fullscreen_auto_hide) || self.bars_timer.is_some() {
            return;
        }
        let executor = cx.background_executor().clone();
        self.bars_timer = Some(cx.spawn_in(window, async move |player, cx| {
            let mut remaining = Duration::from_secs(3);
            loop {
                executor.timer(remaining).await;
                let Ok(next) = player.update_in(cx, |player, _, cx| {
                    let next = Duration::from_secs(3)
                        .checked_sub(player.bars_activity.elapsed())
                        .filter(|delay| !delay.is_zero());
                    if next.is_none() {
                        player.bars_timer.take();
                        cx.notify();
                    }
                    next
                }) else {
                    break;
                };
                let Some(next) = next else { break };
                remaining = next;
            }
        }));
    }

    fn update_controls(&self, update: impl FnOnce(&mut crate::WindowControls)) {
        if let Some(session) = &self.window_session {
            let mut controls = session.controls();
            update(&mut controls);
            session.set_controls(controls);
        }
    }

    pub(super) fn restore_topmost(&self, window: &Window) {
        if self.always_on_top {
            Self::apply_topmost(window, true);
        }
    }

    fn apply_topmost(window: &Window, enabled: bool) -> bool {
        use raw_window_handle::{HasWindowHandle, RawWindowHandle};
        use windows::Win32::{
            Foundation::HWND,
            UI::WindowsAndMessaging::{
                HWND_NOTOPMOST, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetWindowPos,
            },
        };
        let Ok(handle) = HasWindowHandle::window_handle(window) else {
            return false;
        };
        let RawWindowHandle::Win32(handle) = handle.as_raw() else {
            return false;
        };
        // The borrowed GPUI handle belongs to this window thread and is used only here.
        unsafe {
            SetWindowPos(
                HWND(handle.hwnd.get() as _),
                Some(if enabled {
                    HWND_TOPMOST
                } else {
                    HWND_NOTOPMOST
                }),
                0,
                0,
                0,
                0,
                SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
            )
        }
        .is_ok()
    }

    fn menu_key(&mut self, key: &str, window: &mut Window, cx: &mut Context<Self>) {
        let Some(mut menu) = self.menu else {
            return;
        };
        let state = self.session.state();
        let items = self.menu_items(menu.root, &state);
        if menu.select.is_some() {
            match key {
                "escape" | "tab" => self.menu = None,
                "home" | "end" if !items.is_empty() => {
                    let index = if key == "home" { 0 } else { items.len() - 1 };
                    menu.child = Some(index);
                    self.menu_child_scroll.scroll_to_item(index);
                    self.menu = Some(menu);
                }
                "enter" | "space" => {
                    if let Some(item) = menu.child.and_then(|index| items.get(index)) {
                        self.activate(item.action, window, cx);
                    }
                }
                "up" | "down" if !items.is_empty() => {
                    let index = menu.child.unwrap_or(0);
                    let index = if key == "up" {
                        index.saturating_sub(1)
                    } else {
                        (index + 1).min(items.len() - 1)
                    };
                    menu.child = Some(index);
                    self.menu_child_scroll.scroll_to_item(index);
                    self.menu = Some(menu);
                }
                key if key.chars().count() == 1 => {
                    let prefix = key.to_lowercase();
                    let start = menu.child.map_or(0, |index| index + 1);
                    if let Some((index, _)) = items
                        .iter()
                        .enumerate()
                        .cycle()
                        .skip(start)
                        .take(items.len())
                        .find(|(_, item)| item.label.to_lowercase().starts_with(&prefix))
                    {
                        menu.child = Some(index);
                        self.menu_child_scroll.scroll_to_item(index);
                        self.menu = Some(menu);
                    }
                }
                _ => {}
            }
            cx.notify();
            return;
        }
        match key {
            "escape" => self.menu = None,
            "left" => {
                menu.child = None;
                menu.submenu_open = false;
                self.menu = Some(menu);
            }
            "up" | "down" => {
                let advance = |current: usize, count: usize| {
                    (current + if key == "up" { count - 1 } else { 1 }) % count
                };
                if let Some(child) = menu.child
                    && !items.is_empty()
                {
                    let index = advance(child, items.len());
                    menu.child = Some(index);
                    self.menu_child_scroll.scroll_to_item(index);
                } else {
                    let roots = self
                        .menu_roots(&state)
                        .map(|(id, _)| id)
                        .collect::<Vec<_>>();
                    menu.root_row = roots.iter().position(|id| *id == menu.root).map_or_else(
                        || if key == "up" { roots.len() - 1 } else { 0 },
                        |current| advance(current, roots.len()),
                    );
                    menu.root = roots[menu.root_row];
                    menu.child = None;
                    menu.submenu_open = false;
                    self.menu_root_scroll.scroll_to_item(menu.root_row);
                    self.menu_child_scroll.scroll_to_item(0);
                }
                self.menu = Some(menu);
            }
            "enter" | "right" if menu.child.is_none() && !items.is_empty() => {
                menu.child = Some(0);
                menu.submenu_open = true;
                self.menu = Some(menu);
            }
            "enter" if Self::root_action(menu.root).is_some() => {
                if let Some(action) = Self::root_action(menu.root) {
                    self.activate(action, window, cx);
                }
            }
            "enter" => {
                if let Some(item) = menu.child.and_then(|index| items.get(index)) {
                    self.activate(item.action, window, cx);
                }
            }
            _ => {}
        }
        cx.notify();
    }

    fn poll_stream_statistics(&mut self, window: &Window, cx: &mut Context<Self>) {
        let _ = self.session.send(Command::ReadStreamStatistics);
        let executor = cx.background_executor().clone();
        self.statistics_task = Some(cx.spawn_in(window, async move |player, cx| {
            loop {
                executor.timer(Duration::from_secs(1)).await;
                if player
                    .update_in(cx, |player, _, _| {
                        let _ = player.session.send(Command::ReadStreamStatistics);
                    })
                    .is_err()
                {
                    break;
                }
            }
        }));
    }

    pub(super) fn close_panel(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.panel = None;
        self.statistics_task.take();
        self.menu = None;
        self.panel_return_focus
            .take()
            .unwrap_or_else(|| self.root_focus.clone())
            .focus(window, cx);
        cx.notify();
    }

    fn key(&mut self, event: &gpui::KeyDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        let key = event.keystroke.key.as_str();
        let shift = event.keystroke.modifiers.shift;
        if event.is_held
            && (self.menu.is_some()
                || (self.panel.is_some() && self.panel != Some(Panel::JumpToTime))
                || matches!(key, "escape" | "f11"))
        {
            return;
        }
        if self.menu.is_some() {
            let move_focus = key == "tab" && self.menu.is_some_and(|menu| menu.select.is_some());
            let select_key = if self.menu.is_some_and(|menu| menu.select.is_some())
                && !event.keystroke.modifiers.modified()
            {
                event
                    .keystroke
                    .key_char
                    .as_deref()
                    .filter(|character| !character.trim().is_empty())
                    .unwrap_or(key)
            } else {
                key
            };
            self.menu_key(select_key, window, cx);
            if !move_focus {
                return;
            }
        }
        if self.panel == Some(Panel::JumpToTime)
            && !matches!(key, "escape" | "tab")
            && self.jump_focus.is_focused(window)
        {
            self.jump_key(event, window, cx);
            return;
        }
        if self.panel.is_some() {
            match key {
                "escape" => self.close_panel(window, cx),
                "tab" => {
                    let start = window.focused(cx);
                    loop {
                        let previous = window.focused(cx);
                        if shift {
                            window.focus_prev(cx);
                        } else {
                            window.focus_next(cx);
                        }
                        if self.panel_focus.contains_focused(window, cx)
                            || window.focused(cx) == previous
                            || window.focused(cx) == start
                        {
                            break;
                        }
                    }
                    cx.notify();
                }
                _ => {}
            }
            return;
        }
        if (shift && key == "f10") || matches!(key, "menu" | "contextmenu" | "apps") {
            let center = window.viewport_size();
            self.open_menu(
                point(center.width / 2.0, center.height / 2.0),
                true,
                window,
                cx,
            );
            return;
        }
        self.show_bars(window, cx);
        let state = self.session.state();
        if key == "escape" {
            if self.playlist {
                self.activate(Action::Playlist, window, cx);
                self.root_focus.focus(window, cx);
            } else if window.is_fullscreen() {
                self.activate(Action::Fullscreen, window, cx);
            } else if self.cinema {
                self.activate(Action::Cinema, window, cx);
            } else {
                self.root_focus.focus(window, cx);
            }
            return;
        }
        if self.shortcuts.is_some() {
            if self.configured_shortcut(event, &state, window, cx) {
                return;
            }
        } else if self.fallback_shortcut(event, &state, window, cx) {
            return;
        }
        if event.is_held && !self.timeline_focus.is_focused(window) {
            return;
        }
        match key {
            "tab" => {
                if shift {
                    window.focus_prev(cx);
                } else {
                    window.focus_next(cx);
                }
                cx.notify();
            }
            "i" => self.activate(Action::Panel(Panel::StreamStatistics), window, cx),
            "f11" => {
                self.fullscreen_auto_hide = !window.is_fullscreen();
                self.activate(Action::Fullscreen, window, cx);
            }
            "f" => self.activate(Action::Fullscreen, window, cx),
            "?" => self.activate(Action::Panel(Panel::Shortcuts), window, cx),
            "/" if shift => self.activate(Action::Panel(Panel::Shortcuts), window, cx),
            "enter"
                if self.root_focus.is_focused(window) && state.phase == PlaybackPhase::Failed =>
            {
                self.activate(Action::Retry, window, cx);
            }
            _ if self.switching || state.phase != PlaybackPhase::Ready => {}
            "space"
                if self.root_focus.is_focused(window)
                    || self.timeline_focus.is_focused(window)
                    || self.volume_focus.is_focused(window) =>
            {
                self.activate(Action::Playback, window, cx)
            }
            #[cfg(feature = "performance-probe")]
            "f8" => self.send(Command::ReportMetrics),
            #[cfg(feature = "performance-probe")]
            "f7" => self.send(Command::SelectTrack(TrackKind::Sub, Some(2))),
            "v" => self.send(Command::Subtitles),
            "m" => self.send(Command::ToggleMute),
            "b" => self.send(Command::Audio),
            "l" => self.activate(Action::Playlist, window, cx),
            "1" => self.activate(Action::View(ViewMode::Minimal), window, cx),
            "2" => self.activate(Action::View(ViewMode::Compact), window, cx),
            "3" => self.activate(Action::View(ViewMode::Normal), window, cx),
            "up" | "down" if self.root_focus.is_focused(window) => {
                self.change_volume(key == "up");
            }
            "," | "." => self.activate(Action::Frame(key == "."), window, cx),
            _ => {
                if self.volume_focus.is_focused(window) {
                    let volume = state.volume.unwrap_or(0.0);
                    let value = match key {
                        "left" | "down" => volume - 5.0,
                        "right" | "up" => volume + 5.0,
                        "pageup" => volume + 10.0,
                        "pagedown" => volume - 10.0,
                        "home" => 0.0,
                        "end" => 100.0,
                        _ => return,
                    };
                    self.set_volume(value);
                    return;
                }
                let Some(range) = state.seek_window() else {
                    return;
                };
                let position = self.position(&state, range.end, Instant::now());
                let focused = self.timeline_focus.is_focused(window);
                let target = match key {
                    "left" => position - 5.0,
                    "right" => position + 5.0,
                    "up" if focused => position + 5.0,
                    "down" if focused => position - 5.0,
                    "pageup" if focused => position + 60.0,
                    "pagedown" if focused => position - 60.0,
                    "home" if focused => range.start,
                    "end" if focused => range.end,
                    _ => return,
                };
                self.finish_seek(target, cx);
            }
        }
    }

    fn take_worker(&self) -> Option<ClosingPlayback> {
        let worker = self.session.worker.borrow_mut().take()?;
        let video = self.session.video.borrow_mut().close(&worker);
        Some(ClosingPlayback {
            video,
            stopped: self.session.stopped.borrow_mut().take(),
            _worker: worker,
        })
    }

    pub fn close(&self, window: &Window) {
        self.smtc.borrow_mut().close();
        self.timeline_preview.borrow_mut().close();
        if let Some(session) = &self.window_session {
            session.remember(window);
        }
        if let Some(request) = &self.catalog_request {
            request.cancel();
        }
        if let Some(detection) = &self.section_detection {
            detection.cancel();
        }
        if let Some(worker) = self.take_worker() {
            self.closing_worker.replace(Some(worker));
        }
    }

    fn select_popup(
        &self,
        menu: Menu,
        trigger: SelectTrigger,
        items: Vec<MenuItem>,
        cx: &Context<Self>,
    ) -> impl IntoElement {
        let height = menu.child_height(items.len());
        div()
            .id("select-list")
            .role(gpui::Role::ListBox)
            .accessibility_id("select-list")
            .aria_label(trigger.label)
            .absolute()
            .left(menu.child_left())
            .top(menu.child_top(items.len()))
            .w(menu.width)
            .bg(rgb(WHITE))
            .border_2()
            .border_color(rgb(SHADOW))
            .occlude()
            .child(
                div()
                    .id("select-options")
                    .max_h((height - px(4.0)).max(px(0.0)))
                    .overflow_y_scroll()
                    .track_scroll(&self.menu_child_scroll)
                    .children(items.into_iter().enumerate().map(|(index, item)| {
                        let highlighted = menu.child == Some(index);
                        let foreground = if highlighted { WHITE } else { BLACK };
                        div()
                            .id(("select-option", index))
                            .role(gpui::Role::ListBoxOption)
                            .aria_label(item.label.clone())
                            .aria_selected(item.checked)
                            .when(highlighted, |option| option.aria_active_descendant())
                            .h(px(SELECT_ROW_HEIGHT))
                            .px(px(4.0))
                            .flex()
                            .items_center()
                            .gap(px(4.0))
                            .border_b_1()
                            .border_color(rgb(SHADOW))
                            .cursor_pointer()
                            .text_color(rgb(foreground))
                            .bg(rgb(if highlighted {
                                HIGHLIGHT
                            } else if item.checked {
                                RAISED
                            } else {
                                WHITE
                            }))
                            .child(
                                div()
                                    .w(px(10.0))
                                    .flex_shrink_0()
                                    .when(item.checked, |slot| {
                                        slot.child(chrome::icon("Check", 10.0, foreground))
                                    }),
                            )
                            .child(div().min_w_0().truncate().child(item.label))
                            .when(item.checked, |option| {
                                option.font_weight(gpui::FontWeight::BOLD)
                            })
                            .on_hover(cx.listener(move |player, hovered: &bool, _, cx| {
                                if *hovered
                                    && let Some(menu) = &mut player.menu
                                    && menu.select.is_some()
                                    && menu.child != Some(index)
                                {
                                    menu.child = Some(index);
                                    cx.notify();
                                }
                            }))
                            .on_click(cx.listener(move |player, _, window, cx| {
                                player.activate(item.action, window, cx);
                            }))
                    })),
            )
    }

    fn context_menu(
        &self,
        menu: Menu,
        state: &PlaybackState,
        cx: &Context<Self>,
    ) -> impl IntoElement {
        let children = self.menu_items(menu.root, state);
        if let Some(trigger) = menu.select {
            return div().child(self.select_popup(menu, trigger, children, cx));
        }
        let root = panel(menu.width)
            .left(menu.at.x)
            .top(menu.at.y)
            .id("context-menu-root")
            .role(gpui::Role::Menu)
            .aria_label("Контекстное меню");
        let mut root_rows = div()
            .id("menu-root-rows")
            .max_h((menu.viewport_height - px(8.0)).max(px(0.0)))
            .overflow_y_scroll()
            .track_scroll(&self.menu_root_scroll);
        for (root_row, (index, (icon, label))) in self.menu_roots(state).enumerate() {
            root_rows = root_rows.child(
                row(
                    ("menu-root", index),
                    icon,
                    label,
                    if Self::root_action(index).is_none() {
                        "›"
                    } else if index == FULLSCREEN {
                        "F"
                    } else {
                        ""
                    },
                    index == menu.root,
                    false,
                    gpui::Role::MenuItem,
                    menu.child.is_none() && index == menu.root,
                )
                .on_mouse_move(
                    cx.listener(move |this, event: &gpui::MouseMoveEvent, _, cx| {
                        if let Some(menu) = &mut this.menu
                            && menu.pointer_origin.is_none_or(|origin| {
                                (origin.x - event.position.x).abs() > px(1.0)
                                    || (origin.y - event.position.y).abs() > px(1.0)
                            })
                            && (menu.root != index || !menu.submenu_open)
                        {
                            menu.root = index;
                            menu.root_row = root_row;
                            menu.child = None;
                            menu.submenu_open = true;
                            menu.pointer_origin = None;
                            this.menu_child_scroll.scroll_to_item(0);
                            cx.notify();
                        }
                    }),
                )
                .on_click(cx.listener(move |this, _, window, cx| {
                    if let Some(action) = Self::root_action(index) {
                        this.activate(action, window, cx);
                    } else if let Some(menu) = &mut this.menu {
                        menu.root = index;
                        menu.root_row = root_row;
                        menu.child = None;
                        menu.submenu_open = true;
                        cx.notify();
                    }
                })),
            );
        }
        let mut container = div().absolute().size_full().child(root.child(root_rows));
        if menu.submenu_open && !children.is_empty() {
            let mut submenu = panel(menu.child_width())
                .left(menu.child_left())
                .top(menu.child_top(children.len()))
                .id("context-menu-submenu")
                .role(gpui::Role::Menu)
                .aria_label("Подменю");
            let mut rows = div()
                .id("submenu-rows")
                .max_h((menu.child_height(children.len()) - px(8.0)).max(px(0.0)))
                .overflow_y_scroll()
                .track_scroll(&self.menu_child_scroll);
            for (index, item) in children.into_iter().enumerate() {
                let role = match item.action {
                    Action::SelectSpeed(_)
                    | Action::SelectTrack(..)
                    | Action::ProviderSubtitle(_)
                    | Action::Quality(_)
                    | Action::RadioQuality(_)
                    | Action::Voice(_)
                    | Action::StreamBuffer(_)
                    | Action::Profile(_)
                    | Action::End(_)
                    | Action::View(_) => gpui::Role::MenuItemRadio,
                    _ => gpui::Role::MenuItem,
                };
                rows = rows.child(
                    row(
                        ("menu-child", index),
                        match item.action {
                            Action::Playback => {
                                if state.paused == Some(true) {
                                    "Play"
                                } else {
                                    "Pause"
                                }
                            }
                            Action::Frame(false) => "StepBack",
                            Action::Frame(true) => "StepForward",
                            Action::SelectSpeed(_) => "Gauge",
                            _ => "",
                        },
                        item.label,
                        item.hint,
                        menu.child == Some(index),
                        item.checked,
                        role,
                        menu.child == Some(index),
                    )
                    .on_mouse_move(cx.listener(move |this, _: &gpui::MouseMoveEvent, _, cx| {
                        if let Some(menu) = &mut this.menu
                            && menu.child != Some(index)
                        {
                            menu.child = Some(index);
                            cx.notify();
                        }
                    }))
                    .on_click(cx.listener(move |this, _, window, cx| {
                        this.activate(item.action, window, cx)
                    })),
                );
            }
            submenu = submenu.child(rows);
            container = container.child(submenu);
        }
        container
    }
}

impl Render for Player {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.sync_minimal_cursor(window);
        let size = window.viewport_size();
        if let Some(mut menu) = self.menu
            && (menu.viewport_width != size.width || menu.viewport_height != size.height)
        {
            if menu.select.is_some() {
                self.menu = None;
            } else {
                menu.width = px(MENU_WIDTH).min(size.width / 2.0);
                menu.viewport_width = size.width;
                menu.viewport_height = size.height;
                let height = self.menu_root_height(&self.session.state());
                menu.at.x = menu.at.x.min((size.width - menu.width).max(px(0.0)));
                menu.at.y = menu.at.y.min((size.height - height).max(px(0.0)));
                self.menu = Some(menu);
            }
        }
        let failure = self
            .session
            .failure
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .clone();
        let session = self.session.clone();
        let chrome_overlay = self.chrome_overlays_video(window);
        let inset = self.video_inset(window);
        let hide_chrome = self.bars_hidden(window, cx);
        let frame = gpu_canvas(move |gpu| {
            if session.render_failed.get() {
                if session.video.borrow().device_changed(gpu) {
                    session.device_changed.set(true);
                    let _ = session.wake.try_send(());
                }
            } else if let Some(worker) = session.worker.borrow().as_ref() {
                match session
                    .video
                    .borrow_mut()
                    .paint(gpu, &session.engine, worker, &session.wake)
                {
                    Ok(true) => {
                        session.device_changed.set(true);
                        let _ = session.wake.try_send(());
                    }
                    Ok(false) => {}
                    Err(error) => {
                        session.render_failed.set(true);
                        session.report_error(error);
                        let _ = session.wake.try_send(());
                    }
                }
            }
        })
        .absolute()
        .top(px(if chrome_overlay {
            0.0
        } else {
            self.top(window) + f32::from(inset)
        }))
        .left(inset)
        .right(px(self.video_right(window)) + inset)
        .bottom(px(if chrome_overlay {
            0.0
        } else {
            self.bottom(window) + f32::from(inset)
        }));
        let state = if self.switching {
            PlaybackState::default()
        } else {
            self.session.state()
        };
        let total = state.duration_seconds.unwrap_or_default();
        let position = self.position(&state, total, Instant::now());
        self.refresh_playing_timeline(&state, position, hide_chrome, window);
        let resolving = self
            .stream
            .as_ref()
            .is_some_and(|stream| stream.resolving_voice);
        let status = if self.switching
            || resolving
            || state.phase == PlaybackPhase::Recovering
            || (state.phase == PlaybackPhase::Opening && self.session.worker.borrow().is_some())
        {
            let title = if state.phase == PlaybackPhase::Recovering
                || (state.phase == PlaybackPhase::Failed && resolving)
            {
                "Восстанавливаем соединение…"
            } else if resolving {
                "Загрузка источника…"
            } else {
                "Открытие эпизода…"
            };
            Some(self.lifecycle_status(title, None, &[], window, cx))
        } else if state.phase == PlaybackPhase::Failed {
            Some(self.lifecycle_status(
                "Ошибка воспроизведения",
                failure.clone(),
                &[("lifecycle-retry", "Повторить попытку", Action::Retry)],
                window,
                cx,
            ))
        } else if state.eof && !state.live {
            let mut actions = vec![("lifecycle-replay", "С начала", Action::Replay)];
            if let Some(next) = self.neighbor(true) {
                actions.push(("lifecycle-next", "Далее", Action::Episode(next)));
            }
            Some(self.lifecycle_status(
                "Воспроизведение завершено",
                failure.clone(),
                &actions,
                window,
                cx,
            ))
        } else {
            None
        };
        div()
            .id("player")
            .role(gpui::Role::Group)
            .accessibility_id("player")
            .aria_label("Плеер")
            .track_focus(&self.root_focus)
            .relative()
            .size_full()
            .bg(rgb(BLACK))
            .on_drop(
                cx.listener(|this, paths: &gpui::ExternalPaths, window, cx| {
                    let paths = paths.paths().iter().take(128).cloned().collect::<Vec<_>>();
                    this.add_files(move || paths, true, window, cx);
                }),
            )
            .on_scroll_wheel(
                cx.listener(|this, event: &gpui::ScrollWheelEvent, window, cx| {
                    let delta = event.delta.pixel_delta(px(24.)).y;
                    if delta != px(0.0) && this.loupe_active(event.position, window) {
                        this.loupe_zoom = (this.loupe_zoom
                            + if delta > px(0.0) { 0.5 } else { -0.5 })
                        .clamp(1.5, 5.0);
                        cx.notify();
                        cx.stop_propagation();
                    } else if this.menu.is_none()
                        && this.panel.is_none()
                        && this.in_video(event.position, window)
                        && this.session.state().phase == PlaybackPhase::Ready
                        && delta != px(0.)
                    {
                        this.change_volume(delta > px(0.));
                        cx.stop_propagation();
                    }
                }),
            )
            .capture_key_down(cx.listener(|this, event: &gpui::KeyDownEvent, window, cx| {
                let key = event.keystroke.key.as_str();
                if this.menu.is_some()
                    && matches!(key, "enter" | "space")
                    && !event.keystroke.modifiers.modified()
                {
                    if !event.is_held {
                        this.menu_key(key, window, cx);
                    }
                    // The focused control would otherwise turn this into a click on key-up.
                    window.prevent_default();
                    cx.stop_propagation();
                }
            }))
            .on_key_down(cx.listener(|this, event: &gpui::KeyDownEvent, window, cx| {
                this.key(event, window, cx);
                if event.keystroke.key == "tab" {
                    window.prevent_default();
                }
            }))
            .on_mouse_down(
                MouseButton::Right,
                cx.listener(|this, event: &gpui::MouseDownEvent, window, cx| {
                    if this.panel.is_none() {
                        this.open_menu(event.position, false, window, cx);
                    }
                }),
            )
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|this, event: &gpui::MouseDownEvent, window, cx| {
                    if let Some(menu) = this.menu {
                        let state = this.session.state();
                        let count = this.menu_items(menu.root, &state).len();
                        if !menu.contains(event.position, count, this.menu_root_height(&state)) {
                            this.menu = None;
                            cx.notify();
                        }
                    } else if this.panel.is_none() && this.in_video(event.position, window) {
                        this.root_focus.focus(window, cx);
                        let state = this.session.state();
                        if this.pause_on_video_click
                            && !this.switching
                            && state.phase == PlaybackPhase::Ready
                            && !state.eof
                        {
                            this.video_press = Some(event.position);
                        }
                    }
                }),
            )
            .on_modifiers_changed(cx.listener(|this, _, _, cx| {
                if this.loupe_enabled {
                    cx.notify();
                }
            }))
            .on_mouse_move(
                cx.listener(|this, event: &gpui::MouseMoveEvent, window, cx| {
                    if this.auto_hide || this.fullscreen_auto_hide {
                        this.show_bars(window, cx);
                    }
                    if this.loupe_enabled && window.modifiers().alt {
                        cx.notify();
                    }
                    if this.volume_drag.is_some() {
                        this.set_volume_at(event.position.x);
                        cx.notify();
                    }
                    if let Some(drag) = &mut this.drag {
                        drag.seconds = drag.at(event.position.x, window.modifiers().control);
                        let now = Instant::now();
                        if drag.preview.is_none_or(|(at, previous)| {
                            now.duration_since(at) >= Duration::from_millis(80)
                                && (drag.seconds - previous).abs() >= 0.5
                        }) {
                            drag.preview = Some((now, drag.seconds));
                            if let Err(error) = this.session.seek(Seek::Preview(drag.seconds)) {
                                this.session.report_error(error);
                            }
                        }
                        cx.notify();
                    }
                }),
            )
            .on_mouse_up(
                MouseButton::Left,
                cx.listener(|this, event: &gpui::MouseUpEvent, window, cx| {
                    let pressed = this.video_press.take();
                    if this.volume_drag.is_some() {
                        this.set_volume_at(event.position.x);
                        if let Some((_, value)) = this.volume_drag.take() {
                            this.volume_commit = Some((value, Instant::now()));
                        }
                        cx.notify();
                    }
                    if let Some(drag) = this.drag.take() {
                        this.finish_seek(drag.at(event.position.x, window.modifiers().control), cx);
                    } else if pressed.is_some_and(|point| {
                        f32::from((event.position.x - point.x).abs()) <= 4.0
                            && f32::from((event.position.y - point.y).abs()) <= 4.0
                    }) && this.in_video(event.position, window)
                        && this.panel.is_none()
                        && this.menu.is_none()
                    {
                        this.activate(Action::Playback, window, cx);
                    }
                }),
            )
            .font_family("Microsoft Sans Serif")
            .text_size(px(FONT_SIZE))
            .children(self.video_frame(window))
            .child(frame)
            .when_some(self.video_fade(&state, position, window), |root, fade| {
                root.child(fade)
            })
            .when_some(self.loupe(window), |root, loupe| root.child(loupe))
            .when(
                self.info_osd.is_some() && self.panel.is_none() && self.menu.is_none(),
                |root| root.child(self.info_overlay(&state, window)),
            )
            .when_some(state.icy_title.clone(), |root, title| {
                root.child(
                    div()
                        .absolute()
                        .top(px(self.top(window)))
                        .bottom(px(self.bottom(window)))
                        .left_0()
                        .right_0()
                        .px(px(20.0))
                        .flex()
                        .items_center()
                        .justify_center()
                        .text_center()
                        .text_color(rgb(WHITE))
                        .child(title.to_string()),
                )
            })
            .when(
                status.is_none() && (failure.is_some() || (self.network && state.buffering)),
                |root| {
                    root.child(
                        div()
                            .absolute()
                            .top(px(self.top(window) + 10.0))
                            .left(px(10.0))
                            .text_color(rgb(WHITE))
                            .child(failure.map_or_else(
                                || "Буферизация…".into(),
                                |error| format!("Ошибка воспроизведения: {error}"),
                            )),
                    )
                },
            )
            .when(
                !hide_chrome
                    && self.top(window) > 0.0
                    && (self.queue.services.is_some()
                        || self.network
                        || self.session.video.borrow().has_frame()),
                |root| root.child(self.header(window, cx)),
            )
            .when(
                !hide_chrome
                    && self.bottom(window) > 0.0
                    && (self.queue.services.is_some()
                        || self.network
                        || self.session.video.borrow().has_frame()),
                |root| root.child(self.chrome(&state, position, total, window, cx)),
            )
            .children(self.timeline_preview_overlay(
                window,
                hide_chrome || state.phase != PlaybackPhase::Ready,
            ))
            .when(self.playlist, |root| {
                root.child(self.playlist_panel(&state, position, total, window, cx))
            })
            .when_some(self.episode_hover_preview(window), |root, preview| {
                root.child(preview)
            })
            .when_some(self.chapter_skip_button(window, cx), |root, skip| {
                root.child(skip)
            })
            .when_some(status, |root, status| root.child(status))
            .when_some(self.panel, |root, panel| {
                root.child(self.overlay_panel(panel, &state, window, cx))
            })
            .when_some(self.menu, |element, menu| {
                element.child(self.context_menu(menu, &state, cx))
            })
            .into_any_element()
    }
}

fn profile_label(profile: PlaybackProfile) -> &'static str {
    match profile {
        PlaybackProfile::Basic => "Основной",
        PlaybackProfile::Speed => "Скорость",
        PlaybackProfile::Quality => "Качество",
    }
}

fn panel(width: Pixels) -> Div {
    div()
        .absolute()
        .w(width)
        .p(px(2.0))
        .bg(rgb(WHITE))
        .border_2()
        .border_color(rgb(SHADOW))
        .shadow_sm()
}

fn row(
    id: (&'static str, usize),
    icon: &'static str,
    title: impl Into<gpui::SharedString>,
    hint: &'static str,
    selected: bool,
    checked: bool,
    role: gpui::Role,
    active: bool,
) -> gpui::Stateful<Div> {
    let title: gpui::SharedString = title.into();
    let radio = role == gpui::Role::MenuItemRadio;
    let foreground = if selected { WHITE } else { BLACK };
    div()
        .id(id)
        .role(role)
        .aria_label(if radio && !hint.is_empty() {
            format!("{title} · {hint}").into()
        } else {
            title.clone()
        })
        .when(
            matches!(
                role,
                gpui::Role::MenuItemRadio | gpui::Role::MenuItemCheckBox
            ),
            |row| {
                row.aria_toggled(if checked {
                    gpui::Toggled::True
                } else {
                    gpui::Toggled::False
                })
            },
        )
        .when(active, |row| row.aria_active_descendant())
        .h(px(MENU_ROW_HEIGHT))
        .relative()
        .px(px(6.0))
        .flex()
        .items_center()
        .gap(px(6.0))
        .cursor_pointer()
        .font_family("Microsoft Sans Serif")
        .text_size(px(FONT_SIZE))
        .text_color(rgb(foreground))
        .when(selected, |row| row.bg(rgb(HIGHLIGHT)))
        .child(chrome::bevel(SHADOW, BEVEL_LIGHT, 2.0))
        .when(radio, |row| {
            row.child(div().w(px(12.0)).flex_shrink_0().when(checked, |mark| {
                mark.child(chrome::icon("Check", 12.0, foreground))
            }))
        })
        .when(!icon.is_empty(), |row| {
            row.child(chrome::icon(
                icon,
                14.0,
                if selected { WHITE } else { BLACK },
            ))
        })
        .child(div().flex_1().truncate().child(title))
        .when(!hint.is_empty(), |row| {
            row.child(div().flex_shrink_0().text_size(px(11.0)).child(hint))
        })
}

fn clock(seconds: u64) -> String {
    if seconds >= 3600 {
        format!(
            "{}:{:02}:{:02}",
            seconds / 3600,
            seconds / 60 % 60,
            seconds % 60
        )
    } else {
        format!("{}:{:02}", seconds / 60, seconds % 60)
    }
}
