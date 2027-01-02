use crate::state::{
    Decoder, ExternalTrack, HlsOptions, LocalSidecars, PlaybackPhase, PlaybackSettings,
    PlaybackState, PositionSample, ProviderSubtitle, ReleaseResume, TrackSelection,
};
#[cfg(feature = "ui-host")]
use crate::state::{MediaInfo, TrackKind};
use crate::tracks::{Catalog, Kind};
use libloading::os::windows::{
    LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR, LOAD_LIBRARY_SEARCH_SYSTEM32, Library,
};
use std::collections::BTreeMap;
use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::path::Path;
use std::ptr::{self, NonNull};
use std::sync::mpsc::{self, Receiver, SyncSender, TryRecvError};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle, Thread};
use std::time::{Duration, Instant};

type Handle = *mut c_void;
type Wakeup = Option<unsafe extern "C" fn(*mut c_void)>;

#[repr(C)]
struct Event {
    id: c_int,
    error: c_int,
    token: u64,
    data: *mut c_void,
}

#[repr(C)]
struct EndFile {
    reason: c_int,
    error: c_int,
}

#[repr(C)]
struct HookEvent {
    _name: *const c_char,
    id: u64,
}

#[repr(C)]
struct LogMessage {
    prefix: *const c_char,
    level: *const c_char,
    text: *const c_char,
    log_level: c_int,
}

#[repr(C)]
struct Property {
    _name: *const c_char,
    format: c_int,
    data: *mut c_void,
}

#[repr(C)]
union NodeValue {
    string: *const c_char,
    list: *const NodeList,
    _int64: i64,
    double: f64,
}

#[repr(C)]
struct Node {
    value: NodeValue,
    format: c_int,
}

#[repr(C)]
struct NodeList {
    count: c_int,
    values: *const Node,
    keys: *const *const c_char,
}

impl Node {
    fn entries(&self, format: c_int) -> Option<(&NodeList, &[Node])> {
        if self.format != format {
            return None;
        }
        // libmpv owns the list and its elements for the lifetime of the event.
        let list = unsafe { self.value.list.as_ref() }?;
        if list.count <= 0 || list.values.is_null() {
            return None;
        }
        Some((list, unsafe {
            std::slice::from_raw_parts(list.values, list.count as usize)
        }))
    }

    fn get(&self, key: &CStr) -> Option<&Node> {
        let (list, values) = self.entries(8)?;
        let keys = unsafe { std::slice::from_raw_parts(list.keys, values.len()) };
        keys.iter()
            .zip(values)
            .find_map(|(&name, value)| (unsafe { CStr::from_ptr(name) } == key).then_some(value))
    }

    fn number(&self) -> Option<f64> {
        (self.format == 5)
            .then(|| unsafe { self.value.double })
            .filter(|value| value.is_finite())
    }
}

#[derive(Default)]
struct ExternalTracks {
    audio: Vec<(i64, ExternalTrack)>,
    subtitles: Vec<(i64, ExternalTrack)>,
}

const STREAM_RETRY_DELAYS: [Duration; 3] = [
    Duration::from_millis(750),
    Duration::from_millis(1500),
    Duration::from_secs(3),
];
const STREAM_STALL_TIMEOUT: Duration = Duration::from_secs(8);
const STREAM_OPEN_TIMEOUT: Duration = Duration::from_secs(25);
const STREAM_LOW_RATE_TIMEOUT: Duration = Duration::from_secs(12);
const STREAM_RETRY_RESET: Duration = Duration::from_secs(3);

struct StreamRecovery {
    file: String,
    resume: Option<PlaybackState>,
    stalled_since: Option<Instant>,
    low_rate_since: Option<Instant>,
    opening_deadline: Option<Instant>,
    last_position: Option<f64>,
    healthy_since: Option<Instant>,
    retry_at: Option<Instant>,
    attempts: usize,
    working_route: usize,
    active_route: usize,
}

impl StreamRecovery {
    fn new(file: String, resume: Option<PlaybackState>, now: Instant) -> Self {
        Self {
            file,
            resume,
            stalled_since: None,
            low_rate_since: None,
            opening_deadline: Some(now + STREAM_OPEN_TIMEOUT),
            last_position: None,
            healthy_since: None,
            retry_at: None,
            attempts: 0,
            working_route: 0,
            active_route: 0,
        }
    }

    fn update(
        &mut self,
        state: &mut PlaybackState,
        failed: bool,
        now: Instant,
    ) -> Result<(), String> {
        if state.phase == PlaybackPhase::Failed {
            return Ok(());
        }
        let ready = state.phase == PlaybackPhase::Ready;
        if ready {
            self.opening_deadline = None;
        }
        let position = state.position.map(|sample| sample.seconds);
        let advanced = position
            .zip(self.last_position)
            .is_some_and(|(current, last)| (current - last).abs() >= 0.02);
        if advanced || self.last_position.is_none() {
            self.last_position = position;
        }
        if ready
            && !state.eof
            && state.paused != Some(true)
            && (state.buffering || position.is_some())
        {
            if advanced && !state.buffering {
                self.stalled_since = Some(now);
            } else {
                self.stalled_since.get_or_insert(now);
            }
        } else {
            self.stalled_since = None;
        }
        let low_rate = ready
            && !state.eof
            && state.paused != Some(true)
            && state
                .cache_bytes_per_second
                .is_some_and(|rate| rate < 32_768.0)
            && state.buffered_ahead_seconds.unwrap_or_default() < 4.0;
        if low_rate {
            self.low_rate_since.get_or_insert(now);
        } else {
            self.low_rate_since = None;
        }
        let stalled = self
            .low_rate_since
            .is_some_and(|since| now - since >= STREAM_LOW_RATE_TIMEOUT)
            || self
                .stalled_since
                .is_some_and(|since| now - since >= STREAM_STALL_TIMEOUT)
            || self
                .opening_deadline
                .is_some_and(|deadline| now >= deadline);
        let early_eof = ready
            && state.eof
            && (state.live
                || state
                    .duration_seconds
                    .or_else(|| self.resume.as_ref()?.duration_seconds)
                    .zip(state.position.or_else(|| self.resume.as_ref()?.position))
                    .is_some_and(|(duration, position)| position.seconds + 0.75 < duration));
        if failed || stalled || early_eof {
            state.phase = PlaybackPhase::Recovering;
            state.eof = false;
            self.stalled_since = None;
            self.low_rate_since = None;
            self.opening_deadline = None;
            self.healthy_since = None;
            if self.retry_at.is_none() {
                let Some(delay) = STREAM_RETRY_DELAYS.get(self.attempts) else {
                    if let Some(resume) = &self.resume {
                        *state = resume.clone();
                    }
                    state.phase = PlaybackPhase::Failed;
                    return Err("Не удалось восстановить поток после трёх попыток".into());
                };
                self.retry_at = Some(now + *delay);
            }
        } else if ready && !state.eof && !state.seeking && state.position.is_some() {
            self.resume = Some(state.clone());
            if low_rate || state.buffering || state.paused == Some(true) {
                self.healthy_since = None;
            } else if self.attempts > 0 && advanced {
                let since = *self.healthy_since.get_or_insert(now);
                if now - since >= STREAM_RETRY_RESET {
                    self.attempts = 0;
                    self.working_route = self.active_route;
                    self.healthy_since = None;
                }
            }
        }
        Ok(())
    }

    fn retry(&mut self, now: Instant) -> Option<Command> {
        if self.retry_at.is_some_and(|deadline| now >= deadline) {
            self.retry_at = None;
            self.opening_deadline = Some(now + STREAM_OPEN_TIMEOUT);
            self.last_position = None;
            self.attempts += 1;
            let mut resume = self.resume.clone().unwrap_or_default();
            if resume.live {
                resume.position = None;
            }
            return Some(Command::Open {
                file: self.file.clone(),
                resume: Some(resume),
            });
        }
        None
    }

    fn deadline(&self) -> Option<Instant> {
        [
            self.retry_at,
            self.opening_deadline,
            self.low_rate_since
                .map(|since| since + STREAM_LOW_RATE_TIMEOUT),
            self.stalled_since.map(|since| since + STREAM_STALL_TIMEOUT),
        ]
        .into_iter()
        .flatten()
        .min()
    }
}

fn external_selection(
    selection: Option<TrackSelection>,
    tracks: &[(i64, ExternalTrack)],
) -> Option<TrackSelection> {
    if let Some(TrackSelection::Id(id)) = selection {
        return tracks
            .iter()
            .find(|(track_id, _)| *track_id == id)
            .map(|(_, track)| TrackSelection::External(*track))
            .or(selection);
    }
    selection
}

#[derive(Clone, Copy)]
enum Observed {
    Position,
    Duration,
    Speed,
    Pause,
    Eof,
    Volume,
    Muted,
    AudioDelay,
    SubtitleDelay,
    Audio,
    Subtitles,
    CacheDuration,
    CacheSpeed,
    CacheState,
    Buffering,
    IcyTitle,
}

const OBSERVED: &[(Observed, &CStr, c_int)] = &[
    (Observed::Position, c"time-pos", 5),
    (Observed::Duration, c"duration", 5),
    (Observed::Speed, c"speed", 5),
    (Observed::Pause, c"pause", 3),
    (Observed::Eof, c"eof-reached", 3),
    (Observed::Volume, c"volume", 5),
    (Observed::Muted, c"mute", 3),
    (Observed::AudioDelay, c"audio-delay", 5),
    (Observed::SubtitleDelay, c"sub-delay", 5),
    (Observed::Audio, c"aid", 1),
    (Observed::Subtitles, c"sid", 1),
    (Observed::CacheDuration, c"demuxer-cache-duration", 5),
    (Observed::CacheSpeed, c"cache-speed", 5),
    (Observed::CacheState, c"demuxer-cache-state", 6),
    (Observed::Buffering, c"paused-for-cache", 3),
    (Observed::IcyTitle, c"metadata/by-key/icy-title", 1),
];

impl Observed {
    fn apply(self, property: &Property, state: &mut PlaybackState) {
        match self {
            Self::Position => {
                state.position = property
                    .number()
                    .filter(|value| *value >= 0.0)
                    .map(|seconds| PositionSample {
                        seconds,
                        observed_at: Instant::now(),
                    });
            }
            Self::Duration => {
                state.duration_seconds = property.number().filter(|value| *value >= 0.0)
            }
            Self::Speed => state.speed = property.number().filter(|value| *value > 0.0),
            Self::Pause => state.paused = property.flag(),
            Self::Eof => state.eof = property.flag() == Some(true),
            Self::Volume => state.volume = property.number(),
            Self::Muted => state.muted = property.flag(),
            Self::AudioDelay => state.audio_delay = property.number(),
            Self::SubtitleDelay => state.subtitle_delay = property.number(),
            Self::Audio => state.audio = property.track(),
            Self::Subtitles => state.subtitles = property.track(),
            Self::CacheDuration => {
                state.buffered_ahead_seconds = property.number().filter(|value| *value > 0.0);
            }
            Self::CacheSpeed => {
                state.cache_bytes_per_second = property.number().filter(|rate| *rate >= 0.0)
            }
            Self::Buffering => state.buffering = property.flag() == Some(true),
            Self::IcyTitle => {
                state.icy_title = property
                    .text()
                    .map(|title| {
                        title
                            .chars()
                            .filter(|ch| !ch.is_control())
                            .take(512)
                            .collect::<String>()
                    })
                    .filter(|title| !title.trim().is_empty())
                    .map(Arc::from);
            }
            Self::CacheState if state.live => {
                state.live_window = property.live_window(state.position.map(|p| p.seconds));
            }
            Self::CacheState => {}
        }
    }
}

impl Property {
    fn live_window(&self, position: Option<f64>) -> Option<crate::state::SeekWindow> {
        if self.format != 6 || self.data.is_null() {
            return None;
        }
        let cache = unsafe { &*self.data.cast::<Node>() };
        let (_, ranges) = cache.get(c"seekable-ranges")?.entries(7)?;
        ranges
            .iter()
            .filter_map(|range| {
                let start = range.get(c"start")?.number()?.max(0.0);
                let end = range.get(c"end")?.number()?;
                (end > start).then_some(crate::state::SeekWindow { start, end })
            })
            .max_by(|a, b| {
                let contains = |range: &crate::state::SeekWindow| {
                    position.is_some_and(|p| p >= range.start && p <= range.end)
                };
                contains(a).cmp(&contains(b)).then(a.end.total_cmp(&b.end))
            })
    }

    fn number(&self) -> Option<f64> {
        (self.format == 5 && !self.data.is_null())
            .then(|| unsafe { *self.data.cast::<f64>() })
            .filter(|value| value.is_finite())
    }

    fn flag(&self) -> Option<bool> {
        (self.format == 3 && !self.data.is_null())
            .then(|| unsafe { *self.data.cast::<c_int>() != 0 })
    }

    fn text(&self) -> Option<&str> {
        if self.format != 1 || self.data.is_null() {
            return None;
        }
        let value = unsafe { *self.data.cast::<*const c_char>() };
        if value.is_null() {
            return None;
        }
        unsafe { CStr::from_ptr(value) }.to_str().ok()
    }

    fn track(&self) -> Option<TrackSelection> {
        TrackSelection::parse(self.text()?)
    }
}

#[repr(C)]
struct Param {
    kind: c_int,
    data: *mut c_void,
}

impl Param {
    fn value<T>(kind: c_int, value: &mut T) -> Self {
        Self {
            kind,
            data: ptr::from_mut(value).cast(),
        }
    }

    fn string(kind: c_int, value: &CStr) -> Self {
        Self {
            kind,
            data: value.as_ptr().cast_mut().cast(),
        }
    }

    const END: Self = Self {
        kind: 0,
        data: ptr::null_mut(),
    };
}

#[repr(C)]
struct D3dInit {
    device: Handle,
}

#[repr(C)]
struct D3dTarget {
    texture: Handle,
}

struct Api {
    _library: Library,
    version: u32,
    create: unsafe extern "C" fn() -> Handle,
    initialize: unsafe extern "C" fn(Handle) -> c_int,
    destroy: unsafe extern "C" fn(Handle),
    option: unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> c_int,
    set_option: unsafe extern "C" fn(Handle, *const c_char, c_int, *mut c_void) -> c_int,
    get_property: unsafe extern "C" fn(Handle, *const c_char, c_int, *mut c_void) -> c_int,
    get_string: unsafe extern "C" fn(Handle, *const c_char) -> *mut c_char,
    set_string: unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> c_int,
    free: unsafe extern "C" fn(*mut c_void),
    command: unsafe extern "C" fn(Handle, u64, *const *const c_char) -> c_int,
    request_logs: unsafe extern "C" fn(Handle, *const c_char) -> c_int,
    observe: unsafe extern "C" fn(Handle, u64, *const c_char, c_int) -> c_int,
    hook_add: unsafe extern "C" fn(Handle, u64, *const c_char, c_int) -> c_int,
    hook_continue: unsafe extern "C" fn(Handle, u64) -> c_int,
    wait: unsafe extern "C" fn(Handle, f64) -> *const Event,
    wakeup: unsafe extern "C" fn(Handle, Wakeup, Handle),
    render_create: unsafe extern "C" fn(*mut Handle, Handle, *mut Param) -> c_int,
    render_update: unsafe extern "C" fn(Handle) -> u64,
    render_callback: unsafe extern "C" fn(Handle, Wakeup, Handle),
    render_frame: unsafe extern "C" fn(Handle, *mut Param) -> c_int,
    render_swap: unsafe extern "C" fn(Handle),
    render_free: unsafe extern "C" fn(Handle),
}

impl Api {
    fn load(path: &Path) -> Result<Self, Box<dyn std::error::Error>> {
        if !path.is_absolute() {
            return Err("An absolute libmpv path is required".into());
        }
        // The probe accepts an absolute path to the separately verified release DLL.
        let library = unsafe {
            Library::load_with_flags(
                path,
                LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32,
            )?
        };
        macro_rules! symbol {
            ($name:literal) => {
                unsafe { *library.get(concat!($name, "\0").as_bytes())? }
            };
        }
        let version: unsafe extern "C" fn() -> u32 = symbol!("mpv_client_api_version");
        let version = unsafe { version() };
        if version >> 16 != 2 || (version & 0xffff) < 7 {
            return Err(format!("D3D11 requires mpv Client API 2.7+, found {version:#x}").into());
        }
        Ok(Self {
            version,
            create: symbol!("mpv_create"),
            initialize: symbol!("mpv_initialize"),
            destroy: symbol!("mpv_terminate_destroy"),
            option: symbol!("mpv_set_option_string"),
            set_option: symbol!("mpv_set_option"),
            get_property: symbol!("mpv_get_property"),
            get_string: symbol!("mpv_get_property_string"),
            set_string: symbol!("mpv_set_property_string"),
            free: symbol!("mpv_free"),
            command: symbol!("mpv_command_async"),
            request_logs: symbol!("mpv_request_log_messages"),
            observe: symbol!("mpv_observe_property"),
            hook_add: symbol!("mpv_hook_add"),
            hook_continue: symbol!("mpv_hook_continue"),
            wait: symbol!("mpv_wait_event"),
            wakeup: symbol!("mpv_set_wakeup_callback"),
            render_create: symbol!("mpv_render_context_create"),
            render_update: symbol!("mpv_render_context_update"),
            render_callback: symbol!("mpv_render_context_set_update_callback"),
            render_frame: symbol!("mpv_render_context_render"),
            render_swap: symbol!("mpv_render_context_report_swap"),
            render_free: symbol!("mpv_render_context_free"),
            _library: library,
        })
    }
}

fn check(status: c_int, action: &str) -> Result<(), String> {
    if status < 0 {
        return Err(format!("{action}: libmpv error {status}"));
    }
    Ok(())
}

pub struct Engine {
    api: Api,
    handle: NonNull<c_void>,
    exact_seek: bool,
    network: bool,
    http: bool,
    hls_routes: Option<[CString; 2]>,
    sidecars: Option<LocalSidecars>,
    release: Option<ReleaseResume>,
}

#[cfg_attr(not(feature = "ui-host"), allow(dead_code))]
enum NetworkInput<'a> {
    Hls(&'a HlsOptions),
    Http(&'a Path, &'a crate::HttpOptions),
}

// libmpv client calls on this handle are thread-safe. Only the worker consumes events.
unsafe impl Send for Engine {}
unsafe impl Sync for Engine {}

impl Engine {
    pub fn new(
        path: &Path,
        settings: PlaybackSettings,
        sidecars: Option<&LocalSidecars>,
        release: Option<ReleaseResume>,
    ) -> Result<Arc<Self>, Box<dyn std::error::Error>> {
        Self::initialize(path, settings, sidecars, release, None)
    }

    #[cfg(feature = "ui-host")]
    pub fn new_hls(
        path: &Path,
        settings: PlaybackSettings,
        options: &HlsOptions,
    ) -> Result<Arc<Self>, Box<dyn std::error::Error>> {
        Self::initialize(path, settings, None, None, Some(NetworkInput::Hls(options)))
    }

    #[cfg(feature = "ui-host")]
    pub fn new_http(
        path: &Path,
        settings: PlaybackSettings,
        ca_file: &Path,
        options: &crate::HttpOptions,
    ) -> Result<Arc<Self>, Box<dyn std::error::Error>> {
        Self::initialize(
            path,
            settings,
            None,
            None,
            Some(NetworkInput::Http(ca_file, options)),
        )
    }

    fn initialize(
        path: &Path,
        settings: PlaybackSettings,
        sidecars: Option<&LocalSidecars>,
        release: Option<ReleaseResume>,
        network: Option<NetworkInput<'_>>,
    ) -> Result<Arc<Self>, Box<dyn std::error::Error>> {
        let api = Api::load(path)?;
        let hls_routes = match &network {
            Some(NetworkInput::Hls(hls)) => hls
                .alternate_proxy
                .as_deref()
                .filter(|proxy| *proxy != hls.proxy)
                .map(|alternate| {
                    Ok::<_, std::ffi::NulError>([
                        CString::new(hls.proxy.as_str())?,
                        CString::new(alternate)?,
                    ])
                })
                .transpose()?,
            _ => None,
        };
        let handle = NonNull::new(unsafe { (api.create)() }).ok_or("mpv_create returned null")?;
        let engine = Arc::new(Self {
            api,
            handle,
            exact_seek: settings.exact_seek,
            network: network.is_some(),
            http: matches!(&network, Some(NetworkInput::Http(..))),
            hls_routes,
            sidecars: sidecars.cloned(),
            release,
        });
        let volume = CString::new(settings.volume.to_string())?;
        let speed = CString::new(settings.speed.to_string())?;
        for (name, value) in [
            (c"vo", c"libmpv"),
            (c"config", c"no"),
            (c"load-scripts", c"no"),
            (c"ytdl", c"no"),
            (c"osc", c"no"),
            (
                c"hwdec",
                match settings.decoder {
                    Decoder::D3d11va => c"d3d11va",
                    Decoder::Software => c"no",
                },
            ),
            (c"volume", &volume),
            (c"speed", &speed),
            (c"volume-max", c"100"),
            (c"mute", if settings.muted { c"yes" } else { c"no" }),
            (
                c"access-references",
                if engine.network { c"yes" } else { c"no" },
            ),
            (c"idle", c"yes"),
            (c"keep-open", c"yes"),
        ] {
            check(
                unsafe { (engine.api.option)(handle.as_ptr(), name.as_ptr(), value.as_ptr()) },
                &name.to_string_lossy(),
            )?;
        }
        if sidecars.is_some() || engine.network {
            for name in [c"sub-auto", c"audio-file-auto", c"cover-art-auto"] {
                check(
                    unsafe { (engine.api.option)(handle.as_ptr(), name.as_ptr(), c"no".as_ptr()) },
                    &name.to_string_lossy(),
                )?;
            }
        }
        if let Some(sidecars) = sidecars {
            engine.set_paths(c"audio-files", &sidecars.audio)?;
            engine.set_paths(c"sub-files", &sidecars.subtitles)?;
        }
        if let Some(network) = network {
            let local_playlist = matches!(&network, NetworkInput::Hls(hls) if hls.local_playlist);
            let protocols = if local_playlist {
                "extension_picky=no,protocol_whitelist=\"file,http,https,tcp,tls,crypto\""
            } else {
                "extension_picky=no,protocol_whitelist=\"http,https,tcp,tls,crypto\""
            };
            let (headers, proxy, language, subtitle, bitrate) = match &network {
                NetworkInput::Hls(hls) => (
                    hls.headers.as_str(),
                    hls.proxy.as_str(),
                    hls.audio_language.as_str(),
                    hls.subtitle_language.as_str(),
                    hls.bitrate
                        .map_or_else(|| "max".into(), |bitrate| bitrate.to_string()),
                ),
                NetworkInput::Http(ca_file, http) => {
                    let ca_file = ca_file
                        .to_str()
                        .ok_or("TLS certificate path must be UTF-8")?;
                    for (name, value) in [
                        (c"curl-enabled", "no"),
                        (c"tls-verify", "yes"),
                        (c"tls-ca-file", ca_file),
                    ] {
                        engine.set_option(name, value)?;
                    }
                    (
                        http.headers.as_str(),
                        http.proxy.as_str(),
                        "",
                        "",
                        "max".into(),
                    )
                }
            };
            for (name, value) in [
                (c"http-header-fields", headers),
                (c"http-proxy", proxy),
                (c"alang", language),
                (c"slang", subtitle),
                (c"hls-bitrate", bitrate.as_str()),
                (c"cache", "yes"),
                (c"cache-secs", "30"),
                (c"demuxer-max-bytes", "192MiB"),
                (c"demuxer-max-back-bytes", "64MiB"),
                (c"network-timeout", "15"),
                (
                    c"stream-lavf-o",
                    "reconnect=1,reconnect_streamed=1,reconnect_delay_max=5",
                ),
                (c"demuxer-lavf-o", protocols),
            ] {
                engine.set_option(name, value)?;
            }
        }
        check(
            unsafe { (engine.api.initialize)(handle.as_ptr()) },
            "initialize",
        )?;
        if engine.network
            || engine.release.as_ref().is_some_and(|release| {
                release.audio.is_some() || release.subtitles.is_some() || release.position.is_some()
            })
        {
            check(
                unsafe { (engine.api.hook_add)(handle.as_ptr(), 0, c"on_preloaded".as_ptr(), 50) },
                "register release restore hook",
            )?;
        }
        check(
            unsafe { (engine.api.request_logs)(handle.as_ptr(), c"warn".as_ptr()) },
            "request logs",
        )?;
        println!("api={:#x}", engine.api.version);
        Ok(engine)
    }

    fn set_option(&self, name: &CStr, value: &str) -> Result<(), Box<dyn std::error::Error>> {
        let value = CString::new(value)?;
        check(
            unsafe { (self.api.option)(self.handle.as_ptr(), name.as_ptr(), value.as_ptr()) },
            &name.to_string_lossy(),
        )?;
        Ok(())
    }

    #[cfg(feature = "ui-host")]
    pub fn configure_output(
        &self,
        output: &crate::OutputSettings,
        default_audio: bool,
        default_subtitles: bool,
    ) {
        let valid_color = |color: &str| {
            color.strip_prefix('#').is_some_and(|hex| {
                matches!(hex.len(), 6 | 8) && hex.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        };
        let size = output
            .subtitle_size
            .filter(|size| (8..=160).contains(size))
            .map(|size| size.to_string());
        // Network cache duration is independent of the local readahead preset.
        if self.network {
            self.configure_stream_buffer(c"options/cache-secs", output.stream_buffer);
        } else if let Ok(seconds) = CString::new(output.profile.readahead().to_string())
            && self.set_file_option(c"options/demuxer-readahead-secs", &seconds)
        {
            println!("native_readahead seconds={}", output.profile.readahead());
        }
        let audio_filter = audio_filter(
            output.loudnorm,
            if self.network { 0 } else { output.fade_seconds },
            None,
        );
        self.configure_picture(&output.picture);
        let audio_device = output.audio_device.as_str();
        let audio_device = if !matches!(audio_device, "" | "auto")
            && !self
                .audio_devices()
                .iter()
                .any(|device| device.name == audio_device)
        {
            "auto"
        } else {
            audio_device
        };
        for (name, value, valid) in [
            (c"options/af", audio_filter.as_str(), true),
            (c"options/audio-device", audio_device, true),
            (
                c"options/alang",
                output.audio_language.as_str(),
                default_audio,
            ),
            (
                c"options/slang",
                output.subtitle_language.as_str(),
                default_subtitles,
            ),
            (c"options/sub-font", output.subtitle_font.as_str(), true),
            (
                c"options/sub-font-size",
                size.as_deref().unwrap_or_default(),
                true,
            ),
            (
                c"options/sub-color",
                output.subtitle_color.as_str(),
                valid_color(&output.subtitle_color),
            ),
            (
                c"options/sub-back-color",
                output.subtitle_background.as_str(),
                valid_color(&output.subtitle_background),
            ),
            (
                c"options/sub-border-style",
                if output.subtitle_box {
                    "background-box"
                } else {
                    "outline-and-shadow"
                },
                size.is_some(),
            ),
        ] {
            if valid
                && !value.is_empty()
                && value.len() <= 1024
                && !value.chars().any(char::is_control)
                && let Ok(value) = CString::new(value)
                && !self.set_file_option(name, &value)
            {
                eprintln!(
                    "libmpv rejected playback preference {}",
                    name.to_string_lossy()
                );
            }
        }
    }

    #[cfg(feature = "ui-host")]
    fn configure_picture(&self, picture: &crate::state::PictureSettings) {
        let target_peak = picture.target_peak.map(|value| value.clamp(100, 10_000));
        let manual = target_peak.is_some();
        let target_peak = target_peak.map_or_else(|| "auto".into(), |value| value.to_string());
        let prim = match picture.target_prim.as_str() {
            value @ ("bt.709" | "bt.2020" | "dci-p3" | "display-p3") => value,
            _ => "auto",
        };
        let trc = match picture.target_trc.as_str() {
            value @ ("bt.1886" | "srgb" | "linear" | "gamma2.2" | "pq" | "hlg") => value,
            _ => "auto",
        };
        for (name, value) in [
            (
                c"options/brightness",
                picture.brightness.clamp(-100, 100).to_string(),
            ),
            (
                c"options/contrast",
                picture.contrast.clamp(-100, 100).to_string(),
            ),
            (
                c"options/saturation",
                picture.saturation.clamp(-100, 100).to_string(),
            ),
            (c"options/hue", picture.hue.clamp(-100, 100).to_string()),
            (
                c"options/deband",
                if picture.deband { "yes" } else { "no" }.into(),
            ),
            (
                c"options/tone-mapping",
                if manual { "clip" } else { "auto" }.into(),
            ),
            (c"options/target-peak", target_peak),
            (
                c"options/hdr-compute-peak",
                if !manual {
                    "auto"
                } else if picture.hdr_compute_peak {
                    "yes"
                } else {
                    "no"
                }
                .into(),
            ),
            (c"options/target-prim", prim.into()),
            (c"options/target-trc", trc.into()),
        ] {
            if let Ok(value) = CString::new(value)
                && !self.set_file_option(name, &value)
            {
                eprintln!(
                    "libmpv rejected playback preference {}",
                    name.to_string_lossy()
                );
            }
        }
    }

    fn set_paths(&self, option: &CStr, paths: &[String]) -> Result<(), Box<dyn std::error::Error>> {
        if paths.is_empty() {
            return Ok(());
        }
        let paths = paths
            .iter()
            .map(|path| {
                if !Path::new(path).is_absolute() {
                    return Err("Sidecar paths must be absolute".into());
                }
                Ok::<_, Box<dyn std::error::Error>>(CString::new(path.as_str())?)
            })
            .collect::<Result<Vec<_>, _>>()?;
        let values: Vec<_> = paths
            .iter()
            .map(|path| Node {
                value: NodeValue {
                    string: path.as_ptr(),
                },
                format: 1, // MPV_FORMAT_STRING
            })
            .collect();
        let list = NodeList {
            count: values.len().try_into()?,
            values: values.as_ptr(),
            keys: ptr::null(),
        };
        let mut node = Node {
            value: NodeValue { list: &list },
            format: 7, // MPV_FORMAT_NODE_ARRAY
        };
        // libmpv copies the option before returning. Use an array to preserve path separators.
        check(
            unsafe {
                (self.api.set_option)(
                    self.handle.as_ptr(),
                    option.as_ptr(),
                    6,
                    ptr::from_mut(&mut node).cast(),
                )
            },
            &option.to_string_lossy(),
        )?;
        Ok(())
    }

    fn integer_property(&self, name: &CStr) -> Option<i64> {
        let mut value = 0i64;
        let result = unsafe {
            (self.api.get_property)(
                self.handle.as_ptr(),
                name.as_ptr(),
                4,
                ptr::from_mut(&mut value).cast(),
            )
        };
        (result >= 0).then_some(value)
    }

    fn stream_is_live(&self) -> bool {
        let mut duration = 0.0f64;
        let status = unsafe {
            (self.api.get_property)(
                self.handle.as_ptr(),
                c"duration".as_ptr(),
                5,
                ptr::from_mut(&mut duration).cast(),
            )
        };
        status < 0
            || !duration.is_finite()
            || duration <= 0.0
            || self.string_property(c"partially-seekable").as_deref() == Some("yes")
    }

    fn string_property(&self, name: &CStr) -> Option<String> {
        let value =
            NonNull::new(unsafe { (self.api.get_string)(self.handle.as_ptr(), name.as_ptr()) })?;
        let text = unsafe { CStr::from_ptr(value.as_ptr()) }
            .to_str()
            .ok()
            .map(str::to_owned);
        unsafe { (self.api.free)(value.as_ptr().cast()) };
        text
    }

    #[cfg(feature = "ui-host")]
    pub fn audio_devices(&self) -> Vec<crate::AudioDevice> {
        let count = self
            .integer_property(c"audio-device-list/count")
            .unwrap_or_default()
            .clamp(0, 256);
        (0..count)
            .filter_map(|index| {
                let property =
                    |field| CString::new(format!("audio-device-list/{index}/{field}")).ok();
                Some(crate::AudioDevice {
                    name: self.string_property(&property("name")?)?,
                    description: self
                        .string_property(&property("description")?)
                        .unwrap_or_default(),
                })
            })
            .collect()
    }

    fn external_tracks(&self) -> ExternalTracks {
        let mut tracks = ExternalTracks::default();
        let Some(sidecars) = &self.sidecars else {
            return tracks;
        };
        if sidecars.audio.is_empty() && sidecars.subtitles.is_empty() {
            return tracks;
        }
        let count = self
            .integer_property(c"track-list/count")
            .unwrap_or_default();
        for index in 0..count {
            let property =
                |field: &str| CString::new(format!("track-list/{index}/{field}")).unwrap();
            let Some(path) = self.string_property(&property("external-filename")) else {
                continue;
            };
            let (files, tracks) = match self.string_property(&property("type")).as_deref() {
                Some("audio") => (&sidecars.audio, &mut tracks.audio),
                Some("sub") => (&sidecars.subtitles, &mut tracks.subtitles),
                _ => continue,
            };
            // mpv can remove Windows' verbatim path prefix when reporting a track.
            let file = files.iter().position(|file| file == &path).or_else(|| {
                let path = Path::new(&path).canonicalize().ok()?;
                files.iter().position(|file| Path::new(file) == path)
            });
            if let Some(file) = file
                && let Some(id) = self.integer_property(&property("id"))
            {
                let stream = tracks
                    .iter()
                    .filter(|(_, track)| track.file == file)
                    .count();
                tracks.push((id, ExternalTrack { file, stream }));
            }
        }
        tracks
    }

    fn restore_external(
        &self,
        option: &CStr,
        selection: Option<TrackSelection>,
        tracks: &[(i64, ExternalTrack)],
    ) {
        if let Some(TrackSelection::External(saved)) = selection
            && let Some((id, _)) = tracks.iter().find(|(_, track)| *track == saved)
        {
            let id = CString::new(id.to_string()).unwrap();
            if let Err(error) = check(
                unsafe {
                    (self.api.set_string)(self.handle.as_ptr(), option.as_ptr(), id.as_ptr())
                },
                "restore sidecar",
            ) {
                eprintln!("{error}");
            }
        }
    }

    fn provider_track_id(&self, path: &str) -> Option<i64> {
        let count = self.integer_property(c"track-list/count")?;
        (0..count).find_map(|index| {
            let property = |field| CString::new(format!("track-list/{index}/{field}")).unwrap();
            let file = self.string_property(&property("external-filename"))?;
            if file == path
                || Path::new(&file)
                    .canonicalize()
                    .ok()
                    .zip(Path::new(path).canonicalize().ok())
                    .is_some_and(|(file, path)| file == path)
            {
                self.integer_property(&property("id"))
            } else {
                None
            }
        })
    }

    fn track_catalog(&self) -> Catalog {
        let Some(json) = self.string_property(c"track-list") else {
            return Catalog::default();
        };
        match Catalog::parse(&json) {
            Ok(catalog) => catalog,
            Err(error) => {
                eprintln!("Could not read the libmpv track catalog: {error}");
                Catalog::default()
            }
        }
    }

    #[cfg(feature = "ui-host")]
    fn configure_stream_buffer(&self, property: &CStr, buffer: crate::StreamBuffer) -> bool {
        let seconds = match buffer {
            crate::StreamBuffer::Standard => c"30",
            crate::StreamBuffer::Extended => c"60",
        };
        let applied = self.set_file_option(property, seconds);
        if applied {
            let actual = self
                .string_property(c"cache-secs")
                .and_then(|value| value.parse::<f64>().ok());
            if let Some(actual) = actual {
                println!("native_stream_buffer seconds={actual}");
            }
        }
        applied
    }

    fn set_file_option(&self, option: &CStr, value: &CStr) -> bool {
        let status =
            unsafe { (self.api.set_string)(self.handle.as_ptr(), option.as_ptr(), value.as_ptr()) };
        if let Err(error) = check(status, &option.to_string_lossy()) {
            eprintln!("{error}");
        }
        status >= 0
    }

    fn restore_release(&self, release: &ReleaseResume, catalog: &Catalog) -> bool {
        for (kind, option, preference) in [
            (
                Kind::Audio,
                c"file-local-options/aid",
                release.audio.as_ref(),
            ),
            (
                Kind::Sub,
                c"file-local-options/sid",
                release.subtitles.as_ref(),
            ),
        ] {
            if let Some(value) = preference.and_then(|preference| catalog.resolve(kind, preference))
            {
                self.set_file_option(option, &CString::new(value).unwrap());
            }
        }
        let Some(position) = release.position else {
            return false;
        };
        let mut duration = 0.0f64;
        let status = unsafe {
            (self.api.get_property)(
                self.handle.as_ptr(),
                c"duration".as_ptr(),
                5,
                ptr::from_mut(&mut duration).cast(),
            )
        };
        // A shared timeline key is required upstream. Duration is an additional mismatch check.
        if status < 0
            || !duration.is_finite()
            || !position.duration.is_finite()
            || !(position.seconds > 0.0 && position.seconds < duration)
            || (position.duration - duration).abs() > 0.05
        {
            return false;
        }
        let start = CString::new(format!("{:.6}", position.seconds)).unwrap();
        self.set_file_option(c"file-local-options/hr-seek", c"yes")
            && self.set_file_option(c"file-local-options/start", &start)
    }

    pub fn start(
        self: &Arc<Self>,
        started: Instant,
        on_failure: impl Fn(String) + Send + 'static,
        on_state: impl Fn(PlaybackState) + Send + 'static,
        on_stopped: impl Fn() + Send + 'static,
    ) -> std::io::Result<Worker> {
        let (send, receive) = mpsc::sync_channel(16);
        let engine = self.clone();
        let seek = Arc::new(Mutex::new(PendingSeek::default()));
        let pending = Arc::clone(&seek);
        let thread = thread::Builder::new()
            .name("player-session".into())
            .spawn(move || {
                engine.run(receive, pending, started, on_failure, on_state, on_stopped)
            })?;
        Ok(Worker {
            send: Some(send),
            seek,
            thread: Some(thread),
        })
    }

    #[cfg(feature = "ui-host")]
    fn media_info(&self, provider_tracks: &BTreeMap<i64, Arc<ProviderSubtitle>>) -> Arc<MediaInfo> {
        let read = |property| self.string_property(property);
        let mut tracks: Vec<crate::state::Track> = read(c"track-list")
            .and_then(|json| serde_json::from_str(&json).ok())
            .unwrap_or_default();
        for track in &mut tracks {
            track.provider =
                track.kind == TrackKind::Sub && provider_tracks.contains_key(&track.id);
        }
        Arc::new(MediaInfo {
            width: self.integer_property(c"width"),
            tracks,
            chapters: read(c"chapter-list")
                .and_then(|json| serde_json::from_str(&json).ok())
                .unwrap_or_default(),
        })
    }

    #[cfg(feature = "ui-host")]
    fn radio_renditions(&self) -> Option<Arc<[crate::state::RadioRendition]>> {
        #[derive(serde::Deserialize)]
        struct Entry {
            filename: String,
        }

        // Playlist entries supplied by a station are untrusted. Only offer a
        // small playlist whose URLs differ solely in the trailing bitrate.
        let count = self
            .integer_property(c"playlist-count")
            .filter(|count| (2..=32).contains(count))?;
        let playlist = self
            .string_property(c"playlist")
            .filter(|json| json.len() <= 80_000)?;
        let entries = serde_json::from_str::<Vec<Entry>>(&playlist).ok()?;
        if entries.len() != count as usize {
            return None;
        }
        let selected = self.integer_property(c"playlist-pos")?;
        let mut station = None;
        let mut rates = std::collections::BTreeSet::new();
        let mut renditions = Vec::with_capacity(entries.len());
        for (index, entry) in entries.iter().enumerate() {
            let url = entry.filename.as_str();
            let (path, query) = url.split_once('?').unwrap_or((url, ""));
            let rest = path
                .strip_prefix("https://")
                .or_else(|| path.strip_prefix("http://"))?;
            let (authority, resource) = rest.split_once('/')?;
            if authority.is_empty()
                || authority.contains('@')
                || resource.is_empty()
                || url.len() > 2048
                || url.contains(['#', '\\'])
                || url.chars().any(|ch| ch.is_control() || ch.is_whitespace())
            {
                return None;
            }
            let (base, bitrate) = path.strip_suffix(')')?.rsplit_once('(')?;
            if !base[base.find("://")? + 3..].contains('/')
                || !(2..=4).contains(&bitrate.len())
                || !bitrate.bytes().all(|byte| byte.is_ascii_digit())
                || station.is_some_and(|station| station != (base, query))
            {
                return None;
            }
            station = Some((base, query));
            let bitrate = bitrate.parse::<u16>().ok().filter(|rate| *rate > 0)?;
            if !rates.insert(bitrate) {
                return None;
            }
            renditions.push(crate::state::RadioRendition {
                index,
                bitrate,
                selected: selected == index as i64,
            });
        }
        Some(renditions.into())
    }

    fn run(
        &self,
        commands: Receiver<Command>,
        seek: Arc<Mutex<PendingSeek>>,
        started: Instant,
        on_failure: impl Fn(String),
        on_state: impl Fn(PlaybackState),
        on_stopped: impl Fn(),
    ) {
        let current = thread::current();
        let handle = self.handle.as_ptr();
        // The thread handle outlives the registered callback, including on channel close.
        unsafe {
            (self.api.wakeup)(
                handle,
                Some(unpark),
                ptr::from_ref(&current).cast_mut().cast(),
            )
        };
        for (index, (observed, name, format)) in OBSERVED.iter().enumerate() {
            if matches!(observed, Observed::IcyTitle) && !self.http
                || matches!(observed, Observed::CacheState)
                || !self.network
                    && matches!(
                        observed,
                        Observed::CacheDuration | Observed::CacheSpeed | Observed::Buffering
                    )
            {
                continue;
            }
            if let Err(error) = check(
                unsafe { (self.api.observe)(handle, index as u64, name.as_ptr(), *format) },
                &name.to_string_lossy(),
            ) {
                on_failure(error);
            }
        }
        let mut state = PlaybackState::default();
        let mut published = state.clone();
        #[cfg(feature = "ui-host")]
        let mut snapshots = 0u64;
        #[cfg(feature = "ui-host")]
        let mut publications = 0u64;
        #[cfg(feature = "ui-host")]
        let mut media_info_reads = 0u64;
        #[cfg(feature = "ui-host")]
        let mut read_media_info = |tracks: &BTreeMap<i64, Arc<ProviderSubtitle>>| {
            media_info_reads += 1;
            self.media_info(tracks)
        };
        let mut token = 0;
        let mut open_token = None;
        let mut stop_token = None;
        let mut reopening = false;
        let mut resume = None;
        let mut external_tracks = ExternalTracks::default();
        let mut provider_replies = BTreeMap::<u64, Arc<ProviderSubtitle>>::new();
        #[cfg(feature = "ui-host")]
        let mut external_replies = std::collections::BTreeMap::<u64, bool>::new();
        let mut provider_tracks = BTreeMap::<i64, Arc<ProviderSubtitle>>::new();
        let mut catalog = None;
        let mut recovery = None::<StreamRecovery>;
        let mut observing_live_cache = false;
        #[cfg(feature = "ui-host")]
        let mut audio_effects_reply = None;
        'worker: loop {
            let mut stream_failed = false;
            loop {
                match commands.try_recv() {
                    Ok(command) => {
                        #[cfg(feature = "performance-probe")]
                        if matches!(command, Command::ReportMetrics) {
                            println!(
                                "metrics vo_drops={} decoder_drops={} mistimed={} delayed={} hwdec={}",
                                self.integer_property(c"frame-drop-count").unwrap_or(-1),
                                self.integer_property(c"decoder-frame-drop-count")
                                    .unwrap_or(-1),
                                self.integer_property(c"mistimed-frame-count").unwrap_or(-1),
                                self.integer_property(c"vo-delayed-frame-count")
                                    .unwrap_or(-1),
                                self.string_property(c"hwdec-current")
                                    .unwrap_or_else(|| "unavailable".into()),
                            );
                            continue;
                        }
                        #[cfg(feature = "ui-host")]
                        if let Command::PlaybackProfile(profile) = &command {
                            if !self.network {
                                let result = CString::new(profile.readahead().to_string())
                                    .is_ok_and(|seconds| {
                                        self.set_file_option(c"demuxer-readahead-secs", &seconds)
                                    });
                                if result {
                                    if let Some(seconds) = self
                                        .string_property(c"demuxer-readahead-secs")
                                        .and_then(|value| value.parse::<f64>().ok())
                                    {
                                        println!("native_readahead seconds={seconds}");
                                    }
                                } else {
                                    on_failure(
                                        "Не удалось применить профиль воспроизведения".into(),
                                    );
                                }
                            }
                            continue;
                        }
                        #[cfg(feature = "ui-host")]
                        if let Command::StreamBuffer(buffer) = &command {
                            if self.network && !self.configure_stream_buffer(c"cache-secs", *buffer)
                            {
                                on_failure("Не удалось изменить размер сетевого буфера".into());
                            }
                            continue;
                        }
                        #[cfg(feature = "ui-host")]
                        if matches!(command, Command::ReadMediaInfo) {
                            state.media_info = Some(read_media_info(&provider_tracks));
                            continue;
                        }
                        #[cfg(feature = "ui-host")]
                        if matches!(command, Command::ReadStreamStatistics) {
                            if state.phase == PlaybackPhase::Ready {
                                let nonnegative =
                                    |name| self.integer_property(name).filter(|value| *value >= 0);
                                state.statistics = Some(crate::state::StreamStatistics {
                                    width: nonnegative(c"width").filter(|value| *value > 0),
                                    height: nonnegative(c"height").filter(|value| *value > 0),
                                    fps: self
                                        .string_property(c"estimated-vf-fps")
                                        .and_then(|value| value.parse::<f64>().ok())
                                        .filter(|value| value.is_finite() && *value > 0.0),
                                    dropped: nonnegative(c"frame-drop-count"),
                                    cached_bytes: nonnegative(c"demuxer-cache-state/fw-bytes"),
                                    buffering_percent: nonnegative(c"cache-buffering-state")
                                        .filter(|value| *value <= 100),
                                    cache_idle: self
                                        .string_property(c"demuxer-cache-idle")
                                        .as_deref()
                                        == Some("yes"),
                                });
                            }
                            continue;
                        }
                        #[cfg(feature = "ui-host")]
                        if let Command::RadioQuality(index) = &command
                            && (!self.http
                                || !state.live
                                || state.phase != PlaybackPhase::Ready
                                || !state.radio_renditions.as_ref().is_some_and(|options| {
                                    options
                                        .iter()
                                        .any(|option| option.index == *index && !option.selected)
                                }))
                        {
                            continue;
                        }
                        token += 1;
                        if let Command::SelectProviderSubtitle(track) = &command {
                            if !self.network
                                || stop_token.is_some()
                                || state.phase != PlaybackPhase::Ready
                            {
                                continue;
                            }
                            provider_replies.insert(token, track.clone());
                        }
                        let opening = matches!(command, Command::Open { .. });
                        #[cfg(feature = "ui-host")]
                        if let Command::AddExternalTrack { subtitle, .. } = &command {
                            if external_replies.len() >= 16 {
                                continue;
                            }
                            external_replies.insert(token, *subtitle);
                        }
                        #[cfg(feature = "ui-host")]
                        if matches!(command, Command::AudioEffects { .. }) {
                            audio_effects_reply = Some(token);
                        }
                        let stopping = matches!(command, Command::Stop);
                        if stopping {
                            stop_token = Some(token);
                        }
                        if let Command::Open {
                            file,
                            resume: starting,
                        } = &command
                        {
                            resume = starting.clone();
                            reopening = starting.is_some();
                            open_token = Some(token);
                            if self.network {
                                recovery = Some(StreamRecovery::new(
                                    file.clone(),
                                    starting.clone(),
                                    Instant::now(),
                                ));
                            }
                        }
                        if matches!(command, Command::SetPaused(false)) && state.eof && !state.live
                        {
                            if let Err(error) = self.submit(token, Command::Seek(Seek::Exact(0.0)))
                            {
                                eprintln!("{error}");
                            }
                            token += 1;
                        }
                        if let Err(error) = self.submit(token, command) {
                            #[cfg(feature = "ui-host")]
                            if audio_effects_reply == Some(token) {
                                audio_effects_reply = None;
                                eprintln!("{error}");
                                on_failure("Не удалось применить эффекты звука".into());
                                continue;
                            }
                            #[cfg(feature = "ui-host")]
                            if external_replies.remove(&token).is_some() {
                                on_failure("Не удалось подключить внешнюю дорожку".into());
                                continue;
                            }
                            if provider_replies.remove(&token).is_some() {
                                on_failure("Не удалось подключить субтитры провайдера".into());
                            } else if stopping {
                                eprintln!("{error}");
                                on_stopped();
                            } else if opening && self.network {
                                stream_failed = true;
                            } else if opening {
                                state.phase = PlaybackPhase::Failed;
                                on_failure(error.to_string());
                            } else {
                                eprintln!("{error}");
                            }
                        }
                    }
                    Err(TryRecvError::Disconnected) => break 'worker,
                    Err(TryRecvError::Empty) => break,
                }
            }
            let pending = std::mem::take(
                &mut *seek
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner),
            );
            if stop_token.is_none() {
                for mut request in [pending.commit, pending.preview.map(Seek::Preview)]
                    .into_iter()
                    .flatten()
                {
                    if self.network && state.phase != PlaybackPhase::Ready {
                        continue;
                    }
                    if state.live {
                        let Some(window) = state.live_window else {
                            continue;
                        };
                        request = match request {
                            Seek::Relative(delta) => {
                                let Some(position) = state.position else {
                                    continue;
                                };
                                Seek::Configured(
                                    (position.seconds + f64::from(delta))
                                        .clamp(window.start, window.end),
                                )
                            }
                            Seek::Preview(seconds) => {
                                Seek::Preview(seconds.clamp(window.start, window.end))
                            }
                            Seek::Configured(seconds) => {
                                Seek::Configured(seconds.clamp(window.start, window.end))
                            }
                            Seek::Exact(seconds) => {
                                Seek::Exact(seconds.clamp(window.start, window.end))
                            }
                        };
                    }
                    token += 1;
                    if let Err(error) = self.submit(token, Command::Seek(request)) {
                        eprintln!("{error}");
                    }
                }
            }
            let mut read_track_selection = false;
            loop {
                // wait_event owns data through the next call on this sole event consumer.
                let event = unsafe { &*(self.api.wait)(handle, 0.0) };
                let elapsed = started.elapsed().as_secs_f64() * 1000.0;
                match event.id {
                    0 => break,
                    1 => {
                        state.phase = PlaybackPhase::Failed;
                        on_state(state);
                        on_failure("libmpv shut down".to_owned());
                        break 'worker;
                    }
                    2 if !event.data.is_null() => {
                        let message = unsafe { &*event.data.cast::<LogMessage>() };
                        let prefix = unsafe { CStr::from_ptr(message.prefix) };
                        let text = unsafe { CStr::from_ptr(message.text) };
                        eprintln!(
                            "[{elapsed:.3} ms] {}: {}",
                            prefix.to_string_lossy(),
                            text.to_string_lossy().trim()
                        );
                    }
                    #[cfg(feature = "ui-host")]
                    5 if Some(event.token) == audio_effects_reply => {
                        audio_effects_reply = None;
                        if event.error < 0 {
                            on_failure("Не удалось применить эффекты звука".into());
                        }
                    }
                    5 if Some(event.token) == stop_token => {
                        println!("stop_reply status={} ms={elapsed:.3}", event.error);
                        on_stopped();
                    }
                    5 if Some(event.token) == open_token && event.error < 0 && self.network => {
                        stream_failed = true;
                    }
                    5 if Some(event.token) == open_token && event.error < 0 => {
                        state.phase = PlaybackPhase::Failed;
                        on_failure(format!(
                            "Opening media failed: libmpv error {}",
                            event.error
                        ));
                    }
                    #[cfg(feature = "ui-host")]
                    5 if let Some(subtitle) = external_replies.remove(&event.token) => {
                        let kind = if subtitle { "subtitle" } else { "audio" };
                        println!(
                            "external_track_reply type={kind} status={} ms={elapsed:.3}",
                            event.error
                        );
                        if event.error < 0 {
                            on_failure("Не удалось подключить внешнюю дорожку".into());
                        } else {
                            read_track_selection = true;
                            state.media_info = Some(read_media_info(&provider_tracks));
                        }
                    }
                    5 if provider_replies.contains_key(&event.token) => {
                        let track = provider_replies.remove(&event.token).unwrap();
                        if event.error >= 0
                            && let Some(id) = self.provider_track_id(&track.path)
                        {
                            provider_tracks.insert(id, track);
                            read_track_selection = true;
                            #[cfg(feature = "ui-host")]
                            {
                                state.media_info = Some(read_media_info(&provider_tracks));
                            }
                        } else {
                            on_failure("Не удалось подключить субтитры провайдера".into());
                        }
                    }
                    5 => println!(
                        "command_reply token={} status={} ms={elapsed:.3}",
                        event.token, event.error
                    ),
                    7 if !event.data.is_null() => {
                        // mpv_event_end_file starts with the reason and error fields.
                        let end = unsafe { &*event.data.cast::<EndFile>() };
                        if self.network && end.reason == 4 {
                            stream_failed = true;
                        } else if end.reason == 4 {
                            state.phase = PlaybackPhase::Failed;
                            on_failure(format!("Playback failed: libmpv error {}", end.error));
                        }
                    }
                    6 => {
                        catalog = None;
                        external_tracks = ExternalTracks::default();
                        provider_replies.clear();
                        provider_tracks.clear();
                        state = PlaybackState {
                            phase: if state.phase == PlaybackPhase::Recovering {
                                PlaybackPhase::Recovering
                            } else {
                                PlaybackPhase::Opening
                            },
                            paused: state.paused,
                            speed: state.speed,
                            volume: state.volume,
                            muted: state.muted,
                            ..PlaybackState::default()
                        }
                    }
                    8 => {
                        if stop_token.is_none() {
                            external_tracks = self.external_tracks();
                            read_track_selection = self.release.is_some();
                            if self.release.is_some() && catalog.is_none() {
                                catalog = Some(self.track_catalog());
                            }
                            if let Some(resume) = resume.take() {
                                if let Some(track) = resume.provider_subtitle {
                                    token += 1;
                                    if self
                                        .submit(
                                            token,
                                            Command::SelectProviderSubtitle(track.clone()),
                                        )
                                        .is_ok()
                                    {
                                        provider_replies.insert(token, track);
                                    } else {
                                        on_failure(
                                            "Не удалось восстановить субтитры провайдера".into(),
                                        );
                                    }
                                }
                                self.restore_external(c"aid", resume.audio, &external_tracks.audio);
                                self.restore_external(
                                    c"sid",
                                    resume.subtitles,
                                    &external_tracks.subtitles,
                                );
                                read_track_selection |=
                                    matches!(resume.audio, Some(TrackSelection::External(_)))
                                        || matches!(
                                            resume.subtitles,
                                            Some(TrackSelection::External(_))
                                        );
                            }
                        }
                        if !reopening {
                            state.phase = PlaybackPhase::Ready;
                        }
                        #[cfg(feature = "ui-host")]
                        if self.network {
                            state.media_info = Some(read_media_info(&provider_tracks));
                            if self.http && state.live {
                                state.radio_renditions = self.radio_renditions();
                            }
                        }
                        println!("file_loaded ms={elapsed:.3}");
                    }
                    17 => {
                        #[cfg(feature = "ui-host")]
                        if self.network
                            && let Some(info) = state.media_info.as_mut()
                        {
                            let width = self.integer_property(c"width");
                            if width.is_some() && width != info.width {
                                Arc::make_mut(info).width = width;
                            }
                        }
                        println!("video_reconfig ms={elapsed:.3}");
                    }
                    20 => {
                        state.seeking = true;
                        println!("seek ms={elapsed:.3}");
                    }
                    21 => {
                        if reopening {
                            reopening = false;
                            state.phase = PlaybackPhase::Ready;
                        }
                        state.seeking = false;
                        println!("playback_restart ms={elapsed:.3}");
                    }
                    22 if !event.data.is_null() => {
                        if let Some((observed, _, _)) = OBSERVED.get(event.token as usize) {
                            let property = unsafe { &*event.data.cast::<Property>() };
                            observed.apply(property, &mut state);
                        }
                    }
                    24 => {
                        state.phase = PlaybackPhase::Failed;
                        on_failure("libmpv event queue overflow".to_owned());
                    }
                    25 if !event.data.is_null() => {
                        let hook_id = unsafe { (*event.data.cast::<HookEvent>()).id };
                        if self.network && stop_token.is_none() {
                            state.live = self.stream_is_live();
                            if state.live {
                                self.set_file_option(c"file-local-options/loop-file", c"no");
                            }
                            if state.live
                                && !observing_live_cache
                                && let Some((index, (_, name, format))) =
                                    OBSERVED.iter().enumerate().find(|(_, (observed, _, _))| {
                                        matches!(observed, Observed::CacheState)
                                    })
                            {
                                let status = unsafe {
                                    (self.api.observe)(handle, index as u64, name.as_ptr(), *format)
                                };
                                observing_live_cache = status >= 0;
                            }
                            if !state.live
                                && let Some(position) =
                                    resume.as_ref().and_then(|state| state.position)
                            {
                                let start =
                                    CString::new(format!("{:.6}", position.seconds)).unwrap();
                                self.set_file_option(c"file-local-options/hr-seek", c"yes");
                                self.set_file_option(c"file-local-options/start", &start);
                            }
                        }
                        if let Some(release) = &self.release
                            && stop_token.is_none()
                        {
                            let tracks = self.track_catalog();
                            reopening |= self.restore_release(release, &tracks);
                            catalog = Some(tracks);
                        }
                        if let Err(error) = check(
                            unsafe { (self.api.hook_continue)(handle, hook_id) },
                            "continue release restore hook",
                        ) {
                            on_failure(error);
                        }
                    }
                    _ => {}
                }
            }
            if read_track_selection {
                state.audio = self
                    .string_property(c"aid")
                    .as_deref()
                    .and_then(TrackSelection::parse);
                state.subtitles = self
                    .string_property(c"sid")
                    .as_deref()
                    .and_then(TrackSelection::parse);
            }
            state.provider_subtitle = match state.subtitles {
                Some(TrackSelection::Id(id)) => provider_tracks.get(&id).cloned(),
                _ => None,
            };
            if let Some(stream) = &mut recovery
                && stop_token.is_none()
            {
                let now = Instant::now();
                if let Err(error) = stream.update(&mut state, stream_failed, now) {
                    on_failure(error);
                }
                if let Some(command) = stream.retry(now) {
                    let protocol = if self.http { "HTTP" } else { "HLS" };
                    println!("{protocol} recovery attempt {}", stream.attempts);
                    if let Command::Open {
                        resume: starting, ..
                    } = &command
                    {
                        resume = starting.clone();
                    }
                    reopening = true;
                    token += 1;
                    open_token = Some(token);
                    let mut route_ok = true;
                    if let Some(routes) = &self.hls_routes {
                        let target = stream.working_route ^ usize::from(stream.attempts == 2);
                        if target != stream.active_route {
                            let status = unsafe {
                                (self.api.set_string)(
                                    handle,
                                    c"options/http-proxy".as_ptr(),
                                    routes[target].as_ptr(),
                                )
                            };
                            route_ok = status >= 0;
                            if route_ok {
                                stream.active_route = target;
                                println!(
                                    "HLS recovery route {}",
                                    if routes[target].is_empty() {
                                        "direct"
                                    } else {
                                        "proxy"
                                    }
                                );
                            }
                        }
                    }
                    if !route_ok || self.submit(token, command).is_err() {
                        if let Err(error) = stream.update(&mut state, true, now) {
                            on_failure(error);
                        }
                    }
                }
            }
            #[cfg(feature = "ui-host")]
            {
                snapshots += 1;
            }
            let snapshot = PlaybackState {
                audio: external_selection(state.audio, &external_tracks.audio),
                subtitles: external_selection(state.subtitles, &external_tracks.subtitles),
                audio_identity: catalog
                    .as_ref()
                    .and_then(|tracks| tracks.identity(Kind::Audio, state.audio)),
                subtitle_identity: catalog
                    .as_ref()
                    .and_then(|tracks| tracks.identity(Kind::Sub, state.subtitles)),
                ..state.clone()
            };
            if snapshot != published {
                #[cfg(feature = "ui-host")]
                {
                    publications += 1;
                }
                on_state(snapshot.clone());
                published = snapshot;
            }
            if let Some(deadline) = recovery.as_ref().and_then(StreamRecovery::deadline)
                && stop_token.is_none()
            {
                thread::park_timeout(deadline.saturating_duration_since(Instant::now()));
            } else {
                thread::park();
            }
        }
        unsafe { (self.api.wakeup)(handle, None, ptr::null_mut()) };
        #[cfg(feature = "ui-host")]
        println!(
            "native_session_metrics network={} snapshots={snapshots} publications={publications} media_info_reads={media_info_reads} elapsed_ms={:.1}",
            self.network,
            started.elapsed().as_secs_f64() * 1000.0
        );
    }

    fn submit(&self, token: u64, command: Command) -> Result<(), Box<dyn std::error::Error>> {
        let path;
        let offset;
        let options;
        let provider_label;
        let provider_language;
        let args: &[&CStr] = match command {
            Command::Open { file, resume } => {
                path = CString::new(file)?;
                options = CString::new(resume.map_or_else(String::new, |mut state| {
                    if self.network {
                        state.position = None;
                    }
                    if state.provider_subtitle.is_some() {
                        state.subtitles = None;
                    }
                    recovery_options(state)
                }))?;
                &[c"loadfile", &path, c"replace", c"-1", &options]
            }
            Command::Stop => &[c"stop"],
            #[cfg(feature = "ui-host")]
            Command::AddExternalTrack { file, subtitle } => {
                if !Path::new(&file).is_absolute() {
                    return Err("External tracks must be local files".into());
                }
                path = CString::new(file)?;
                &[
                    if subtitle { c"sub-add" } else { c"audio-add" },
                    &path,
                    c"select",
                ]
            }
            Command::SelectProviderSubtitle(track) => {
                if !Path::new(&track.path).is_absolute() {
                    return Err("Provider subtitles must be a local file".into());
                }
                path = CString::new(track.path.clone())?;
                provider_label = CString::new(track.label.clone())?;
                provider_language = CString::new(track.language.clone())?;
                &[
                    c"sub-add",
                    &path,
                    c"cached",
                    &provider_label,
                    &provider_language,
                ]
            }
            #[cfg(feature = "performance-probe")]
            Command::ReportMetrics => return Ok(()),
            #[cfg(feature = "ui-host")]
            Command::ReadMediaInfo
            | Command::ReadStreamStatistics
            | Command::PlaybackProfile(_)
            | Command::StreamBuffer(_) => return Ok(()),
            #[cfg(feature = "ui-host")]
            Command::SelectTrack(kind, id) => {
                let property = match kind {
                    TrackKind::Audio => c"aid",
                    TrackKind::Sub => c"sid",
                    TrackKind::Other => return Err("unsupported track kind".into()),
                };
                let value = if let Some(id) = id {
                    offset = CString::new(id.to_string())?;
                    offset.as_c_str()
                } else {
                    c"no"
                };
                &[c"set", property, value]
            }
            #[cfg(feature = "ui-host")]
            Command::Volume(value) => {
                offset = CString::new(value.clamp(0.0, 100.0).to_string())?;
                &[c"set", c"volume", &offset]
            }
            #[cfg(feature = "ui-host")]
            Command::TrackDelay { subtitle, seconds } => {
                offset = CString::new(seconds.to_string())?;
                &[
                    c"set",
                    if subtitle {
                        c"sub-delay"
                    } else {
                        c"audio-delay"
                    },
                    &offset,
                ]
            }
            #[cfg(feature = "ui-host")]
            Command::RadioQuality(index) => {
                offset = CString::new(index.to_string())?;
                &[c"playlist-play-index", &offset]
            }
            #[cfg(feature = "ui-host")]
            Command::AudioEffects {
                loudnorm,
                fade_seconds,
                fade_out,
            } => {
                offset = CString::new(audio_filter(loudnorm, fade_seconds, fade_out))?;
                &[c"set", c"af", &offset]
            }
            #[cfg(feature = "ui-host")]
            Command::LoopFile(repeat) => {
                &[c"set", c"loop-file", if repeat { c"inf" } else { c"no" }]
            }
            Command::Pause => &[c"cycle", c"pause"],
            Command::SetPaused(paused) => &[c"set", c"pause", if paused { c"yes" } else { c"no" }],
            Command::FrameStep(true) => &[c"frame-step"],
            Command::FrameStep(false) => &[c"frame-back-step"],
            Command::Speed(speed) => {
                offset = CString::new(speed.to_string())?;
                &[c"set", c"speed", &offset]
            }
            Command::Seek(seek) => {
                let (seconds, mode) = match seek {
                    Seek::Relative(seconds) if self.exact_seek => {
                        (f64::from(seconds), c"relative+exact")
                    }
                    Seek::Relative(seconds) => (f64::from(seconds), c"relative+keyframes"),
                    Seek::Preview(seconds) => (seconds, c"absolute+keyframes"),
                    Seek::Exact(seconds) => (seconds, c"absolute+exact"),
                    Seek::Configured(seconds) if self.exact_seek => (seconds, c"absolute+exact"),
                    Seek::Configured(seconds) => (seconds, c"absolute+keyframes"),
                };
                offset = CString::new(seconds.to_string())?;
                &[c"seek", &offset, mode]
            }
            Command::VolumeUp => &[c"add", c"volume", c"5"],
            Command::VolumeDown => &[c"add", c"volume", c"-5"],
            Command::ToggleMute => &[c"cycle", c"mute"],
            #[cfg(feature = "ui-host")]
            Command::SetMuted(muted) => &[c"set", c"mute", if muted { c"yes" } else { c"no" }],
            Command::Audio => &[c"cycle", c"aid"],
            Command::Subtitles => &[c"cycle", c"sid"],
        };
        let mut args: Vec<_> = args.iter().map(|arg| arg.as_ptr()).collect();
        args.push(ptr::null());
        check(
            unsafe { (self.api.command)(self.handle.as_ptr(), token, args.as_ptr()) },
            "command",
        )?;
        Ok(())
    }
}

#[cfg(feature = "ui-host")]
fn audio_filter(loudnorm: bool, fade_seconds: u8, fade_out: Option<f64>) -> String {
    let seconds = f64::from(fade_seconds.min(12));
    let mut filters = Vec::new();
    if loudnorm {
        filters.push("loudnorm".to_owned());
    }
    if seconds > 0.0 {
        filters.push(format!("afade=t=in:st=0:d={seconds}"));
        if let Some(duration) = fade_out.filter(|duration| duration.is_finite() && *duration > 0.0)
        {
            let fade = seconds.min(duration);
            filters.push(format!("afade=t=out:st={:.3}:d={fade:.3}", duration - fade));
        }
    }
    filters.join(",")
}

fn recovery_options(state: PlaybackState) -> String {
    let mut options = Vec::new();
    if let Some(position) = state.position {
        options.push(format!("start={:.6}", position.seconds));
        options.push("hr-seek=yes".to_owned());
    }
    if let Some(paused) = state.paused {
        options.push(if paused { "pause=yes" } else { "pause=no" }.to_owned());
    }
    if let Some(speed) = state.speed {
        options.push(format!("speed={speed}"));
    }
    for (name, delay) in [
        ("audio-delay", state.audio_delay),
        ("sub-delay", state.subtitle_delay),
    ] {
        if let Some(delay) = delay.filter(|delay| delay.is_finite()) {
            options.push(format!("{name}={delay}"));
        }
    }
    for (name, selection) in [("aid", state.audio), ("sid", state.subtitles)] {
        let value = match selection {
            Some(TrackSelection::Off) => "no".to_owned(),
            Some(TrackSelection::Automatic) => "auto".to_owned(),
            Some(TrackSelection::Id(id)) => id.to_string(),
            Some(TrackSelection::External(_)) | None => continue,
        };
        options.push(format!("{name}={value}"));
    }
    options.join(",")
}

impl Drop for Engine {
    fn drop(&mut self) {
        unsafe { (self.api.destroy)(self.handle.as_ptr()) };
    }
}

unsafe extern "C" fn unpark(data: Handle) {
    unsafe { &*data.cast::<Thread>() }.unpark();
}

pub enum Command {
    Open {
        file: String,
        resume: Option<PlaybackState>,
    },
    Stop,
    SelectProviderSubtitle(Arc<ProviderSubtitle>),
    #[cfg(feature = "performance-probe")]
    ReportMetrics,
    #[cfg(feature = "ui-host")]
    ReadMediaInfo,
    #[cfg(feature = "ui-host")]
    PlaybackProfile(crate::PlaybackProfile),
    #[cfg(feature = "ui-host")]
    StreamBuffer(crate::StreamBuffer),
    #[cfg(feature = "ui-host")]
    ReadStreamStatistics,
    #[cfg(feature = "ui-host")]
    RadioQuality(usize),
    #[cfg(feature = "ui-host")]
    SelectTrack(TrackKind, Option<i64>),
    #[cfg(feature = "ui-host")]
    AddExternalTrack {
        file: String,
        subtitle: bool,
    },
    #[cfg(feature = "ui-host")]
    Volume(f64),
    #[cfg(feature = "ui-host")]
    TrackDelay {
        subtitle: bool,
        seconds: f64,
    },
    #[cfg(feature = "ui-host")]
    LoopFile(bool),
    #[cfg(feature = "ui-host")]
    AudioEffects {
        loudnorm: bool,
        fade_seconds: u8,
        fade_out: Option<f64>,
    },
    Pause,
    SetPaused(bool),
    FrameStep(bool),
    Speed(f64),
    Seek(Seek),
    VolumeUp,
    VolumeDown,
    ToggleMute,
    #[cfg(feature = "ui-host")]
    SetMuted(bool),
    Audio,
    Subtitles,
}

#[derive(Clone, Copy)]
pub enum Seek {
    Relative(i32),
    Preview(f64),
    Exact(f64),
    Configured(f64),
}

#[derive(Default)]
struct PendingSeek {
    commit: Option<Seek>,
    preview: Option<f64>,
}

pub struct Worker {
    send: Option<SyncSender<Command>>,
    seek: Arc<Mutex<PendingSeek>>,
    thread: Option<JoinHandle<()>>,
}

/// A cloneable command handle for a worker that outlives the UI borrow.
#[derive(Clone)]
pub struct CommandSender {
    send: SyncSender<Command>,
    thread: Option<std::thread::Thread>,
}

impl CommandSender {
    pub fn send(&self, command: Command) -> Result<(), String> {
        self.send
            .try_send(command)
            .map_err(|error| error.to_string())?;
        if let Some(thread) = &self.thread {
            thread.unpark();
        }
        Ok(())
    }
}

impl Worker {
    pub fn command_sender(&self) -> Result<CommandSender, String> {
        let send = self.send.as_ref().ok_or("worker stopped")?.clone();
        Ok(CommandSender {
            send,
            thread: self.thread.as_ref().map(|thread| thread.thread().clone()),
        })
    }

    pub fn seek(&self, request: Seek) -> Result<(), String> {
        let thread = self
            .thread
            .as_ref()
            .filter(|thread| !thread.is_finished())
            .ok_or("Playback thread stopped")?;
        {
            let mut pending = self
                .seek
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            match request {
                Seek::Preview(seconds) => pending.preview = Some(seconds),
                Seek::Exact(_) | Seek::Configured(_) => {
                    pending.commit = Some(request);
                    pending.preview = None;
                }
                Seek::Relative(seconds) => {
                    pending.commit = match pending.commit {
                        Some(Seek::Relative(offset)) => {
                            let combined = offset.saturating_add(seconds).clamp(-3600, 3600);
                            (combined != 0).then_some(Seek::Relative(combined))
                        }
                        Some(Seek::Exact(target)) => {
                            Some(Seek::Exact((target + f64::from(seconds)).max(0.0)))
                        }
                        Some(Seek::Configured(target)) => {
                            Some(Seek::Configured((target + f64::from(seconds)).max(0.0)))
                        }
                        _ => Some(request),
                    };
                    pending.preview = None;
                }
            }
        }
        thread.thread().unpark();
        Ok(())
    }

    pub fn cancel_preview(&self) {
        self.seek
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .preview = None;
    }
    pub fn send(&self, command: Command) -> Result<(), String> {
        let send = self.send.as_ref().ok_or("worker stopped")?;
        send.try_send(command).map_err(|error| error.to_string())?;
        if let Some(thread) = &self.thread {
            thread.thread().unpark();
        }
        Ok(())
    }
}

impl Drop for Worker {
    fn drop(&mut self) {
        self.send.take();
        if let Some(thread) = self.thread.take() {
            thread.thread().unpark();
            if thread.join().is_err() {
                eprintln!("engine worker panicked");
            }
        }
    }
}

pub struct RenderContext {
    engine: Arc<Engine>,
    raw: NonNull<c_void>,
}

impl RenderContext {
    /// Creates a render context on an existing D3D11 device.
    ///
    /// # Safety
    ///
    /// `device` must be a live `ID3D11Device`. The caller serializes render calls,
    /// keeps the device alive, and keeps `data` valid for the registered callback
    /// until this context unregisters it on drop. The callback may run on another thread.
    pub unsafe fn new(
        engine: Arc<Engine>,
        device: Handle,
        renderer: Option<&CStr>,
        callback: Wakeup,
        data: Handle,
    ) -> Result<Self, String> {
        let mut init = D3dInit { device };
        let mut params = vec![Param::string(1, c"d3d11"), Param::value(21, &mut init)];
        if let Some(renderer) = renderer {
            if engine.api.version < 0x20007 {
                return Err("selecting a render backend requires Client API 2.7".into());
            }
            params.push(Param::string(23, renderer));
        }
        params.push(Param::END);
        let mut raw = ptr::null_mut();
        check(
            unsafe {
                (engine.api.render_create)(&mut raw, engine.handle.as_ptr(), params.as_mut_ptr())
            },
            "D3D11 render context",
        )?;
        let raw = NonNull::new(raw).ok_or("render context is null")?;
        unsafe { (engine.api.render_callback)(raw.as_ptr(), callback, data) };
        Ok(Self { engine, raw })
    }

    pub fn frame_pending(&self) -> bool {
        unsafe { (self.engine.api.render_update)(self.raw.as_ptr()) & 1 != 0 }
    }

    /// Draws into a texture supplied by the window renderer.
    ///
    /// # Safety
    ///
    /// `texture` must point to a live D3D11 render-target texture on the device
    /// that owns this context. The caller must coordinate access to it and to
    /// the device's immediate context with all other rendering.
    pub unsafe fn draw(&self, texture: Handle) -> Result<(), String> {
        let mut target = D3dTarget { texture };
        let mut params = [Param::value(22, &mut target), Param::END];
        check(
            unsafe { (self.engine.api.render_frame)(self.raw.as_ptr(), params.as_mut_ptr()) },
            "render frame",
        )
    }

    pub fn skip(&self) -> Result<(), String> {
        let mut skip: c_int = 1;
        let mut params = [Param::value(13, &mut skip), Param::END];
        check(
            unsafe { (self.engine.api.render_frame)(self.raw.as_ptr(), params.as_mut_ptr()) },
            "skip frame",
        )
    }
    pub fn swap(&self) {
        unsafe { (self.engine.api.render_swap)(self.raw.as_ptr()) };
    }
}

impl Drop for RenderContext {
    fn drop(&mut self) {
        unsafe {
            (self.engine.api.render_callback)(self.raw.as_ptr(), None, ptr::null_mut());
            (self.engine.api.render_free)(self.raw.as_ptr());
        }
    }
}
