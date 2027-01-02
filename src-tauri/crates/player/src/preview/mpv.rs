use super::error::PreviewError;
use super::gpu::{GpuContext, GpuTexture};
use super::media::{SeekMode, fit_preview_size};
use super::producer::{
    CancelFlag, FrameProducer, GrabOutcome, GrabbedFrame, MediaInfo, ProducerConfig, Renderer,
};
use libloading::os::windows::{
    LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR, LOAD_LIBRARY_SEARCH_SYSTEM32, Library,
};
use std::collections::VecDeque;
use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::path::Path;
use std::ptr::{self, NonNull};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};
use windows::Win32::Graphics::Direct3D11::ID3D11Device;
use windows::core::Interface;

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
struct LogMessage {
    prefix: *const c_char,
    level: *const c_char,
    text: *const c_char,
    log_level: c_int,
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

struct MpvApi {
    _library: Library,
    version: u32,
    create: unsafe extern "C" fn() -> Handle,
    initialize: unsafe extern "C" fn(Handle) -> c_int,
    destroy: unsafe extern "C" fn(Handle),
    option: unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> c_int,
    get_property: unsafe extern "C" fn(Handle, *const c_char, c_int, *mut c_void) -> c_int,
    get_string: unsafe extern "C" fn(Handle, *const c_char) -> *mut c_char,
    free: unsafe extern "C" fn(*mut c_void),
    command: unsafe extern "C" fn(Handle, *const *const c_char) -> c_int,
    request_logs: unsafe extern "C" fn(Handle, *const c_char) -> c_int,
    wait: unsafe extern "C" fn(Handle, f64) -> *const Event,
    error_string: unsafe extern "C" fn(c_int) -> *const c_char,
    render_create: unsafe extern "C" fn(*mut Handle, Handle, *mut Param) -> c_int,
    render_update: unsafe extern "C" fn(Handle) -> u64,
    render_callback: unsafe extern "C" fn(Handle, Wakeup, Handle),
    render_frame: unsafe extern "C" fn(Handle, *mut Param) -> c_int,
    render_swap: unsafe extern "C" fn(Handle),
    render_free: unsafe extern "C" fn(Handle),
}

impl MpvApi {
    fn load(path: &Path) -> Result<Self, PreviewError> {
        if !path.is_absolute() {
            return Err(PreviewError::Config(
                "an absolute libmpv path is required".into(),
            ));
        }
        let path = std::fs::canonicalize(path).map_err(|error| {
            PreviewError::Config(format!(
                "libmpv DLL not found: {} ({error})",
                path.display()
            ))
        })?;
        let library = unsafe {
            Library::load_with_flags(
                &path,
                LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32,
            )
        }
        .map_err(|error| PreviewError::Mpv(format!("load {}: {error}", path.display())))?;
        macro_rules! symbol {
            ($name:literal) => {
                unsafe {
                    *library
                        .get(concat!($name, "\0").as_bytes())
                        .map_err(|error| PreviewError::Mpv(format!("symbol {}: {error}", $name)))?
                }
            };
        }
        let version_fn: unsafe extern "C" fn() -> u32 = symbol!("mpv_client_api_version");
        let version = unsafe { version_fn() };
        if version >> 16 != 2 {
            return Err(PreviewError::Mpv(format!(
                "unsupported libmpv client API {version:#x}"
            )));
        }
        Ok(Self {
            create: symbol!("mpv_create"),
            initialize: symbol!("mpv_initialize"),
            destroy: symbol!("mpv_terminate_destroy"),
            option: symbol!("mpv_set_option_string"),
            get_property: symbol!("mpv_get_property"),
            get_string: symbol!("mpv_get_property_string"),
            free: symbol!("mpv_free"),
            command: symbol!("mpv_command"),
            request_logs: symbol!("mpv_request_log_messages"),
            wait: symbol!("mpv_wait_event"),
            error_string: symbol!("mpv_error_string"),
            render_create: symbol!("mpv_render_context_create"),
            render_update: symbol!("mpv_render_context_update"),
            render_callback: symbol!("mpv_render_context_set_update_callback"),
            render_frame: symbol!("mpv_render_context_render"),
            render_swap: symbol!("mpv_render_context_report_swap"),
            render_free: symbol!("mpv_render_context_free"),
            version,
            _library: library,
        })
    }

    fn error_text(&self, status: c_int) -> String {
        let pointer = unsafe { (self.error_string)(status) };
        if pointer.is_null() {
            return format!("error {status}");
        }
        unsafe { CStr::from_ptr(pointer) }
            .to_string_lossy()
            .into_owned()
    }
}

struct UpdateSignal {
    count: Mutex<u64>,
    cv: Condvar,
}

impl UpdateSignal {
    fn new() -> Self {
        Self {
            count: Mutex::new(0),
            cv: Condvar::new(),
        }
    }

    fn wait_timeout(&self, timeout: Duration) {
        let guard = self.count.lock().unwrap_or_else(|e| e.into_inner());
        let count = *guard;
        let _ = self
            .cv
            .wait_timeout_while(guard, timeout, |current| *current == count);
    }
}

unsafe extern "C" fn on_update(data: *mut c_void) {
    if data.is_null() {
        return;
    }
    let signal = unsafe { &*data.cast::<UpdateSignal>() };
    let mut count = signal.count.lock().unwrap_or_else(|e| e.into_inner());
    *count = count.wrapping_add(1);
    signal.cv.notify_all();
}

#[derive(Default)]
struct Drained {
    loaded: u32,
    restarts: u32,
    fatal: Option<String>,
}

pub struct MpvProducer {
    config: ProducerConfig,
    display_device: Option<ID3D11Device>,
    api: Option<MpvApi>,
    handle: Option<NonNull<c_void>>,
    render: Option<NonNull<c_void>>,
    signal: Option<Arc<UpdateSignal>>,
    gpu: Option<Arc<GpuContext>>,
    info: Option<MediaInfo>,
    logs: VecDeque<String>,
    debug: bool,
}

unsafe impl Send for MpvProducer {}

impl MpvProducer {
    pub fn new(config: ProducerConfig) -> Self {
        Self::for_display(config, None)
    }

    pub(super) fn for_display(
        config: ProducerConfig,
        display_device: Option<ID3D11Device>,
    ) -> Self {
        Self {
            config,
            display_device,
            api: None,
            handle: None,
            render: None,
            signal: None,
            gpu: None,
            info: None,
            logs: VecDeque::new(),
            debug: std::env::var_os("PREVIEW_POC_DEBUG").is_some(),
        }
    }

    fn check(&self, status: c_int, action: &str) -> Result<(), PreviewError> {
        if status < 0 {
            let text = self
                .api
                .as_ref()
                .map_or_else(|| format!("error {status}"), |api| api.error_text(status));
            return Err(PreviewError::Mpv(format!("{action}: {text}")));
        }
        Ok(())
    }

    fn set_option(
        &self,
        handle: NonNull<c_void>,
        name: &CStr,
        value: &CStr,
    ) -> Result<(), PreviewError> {
        let api = self
            .api
            .as_ref()
            .ok_or_else(|| PreviewError::Mpv("API not loaded".to_owned()))?;
        let status = unsafe { (api.option)(handle.as_ptr(), name.as_ptr(), value.as_ptr()) };
        self.check(status, &format!("option {}", name.to_string_lossy()))
    }

    fn open_inner(
        &mut self,
        path: &Path,
        cancel: Option<(u64, &CancelFlag)>,
    ) -> Result<MediaInfo, PreviewError> {
        let path = std::fs::canonicalize(path)
            .map_err(|error| PreviewError::Io(format!("media {}: {error}", path.display())))?;
        let path = path.as_path();
        let api = MpvApi::load(&self.config.dll_path)?;
        let min_minor = match self.config.renderer {
            Renderer::GpuNext => 7,
            Renderer::Gpu => 6,
        };
        if (api.version & 0xffff) < min_minor {
            return Err(PreviewError::Config(format!(
                "renderer {:?} requires libmpv client API 2.{min_minor}+, found {:#x}",
                self.config.renderer, api.version
            )));
        }
        let handle = NonNull::new(unsafe { (api.create)() })
            .ok_or_else(|| PreviewError::Mpv("mpv_create returned null".to_owned()))?;
        self.api = Some(api);
        self.handle = Some(handle);

        let threads = if self.config.decode_threads > 0 {
            Some(CString::new(self.config.decode_threads.to_string()).unwrap())
        } else {
            None
        };
        let hwdec = CString::new(self.config.hwdec.as_arg()).unwrap();
        let options: Vec<(&CStr, &CStr)> = vec![
            (c"vo", c"libmpv"),
            (c"config", c"no"),
            (c"load-scripts", c"no"),
            (c"ytdl", c"no"),
            (c"access-references", c"no"),
            (c"autoload-files", c"no"),
            (c"osc", c"no"),
            (c"terminal", c"no"),
            (c"input-default-bindings", c"no"),
            (c"input-vo-keyboard", c"no"),
            (c"hwdec", hwdec.as_c_str()),
            (c"pause", c"yes"),
            (c"keep-open", c"yes"),
            (c"hr-seek", c"yes"),
            (c"aid", c"no"),
            (c"sid", c"no"),
            (c"sub-auto", c"no"),
            (c"audio-file-auto", c"no"),
            (c"cover-art-auto", c"no"),
            (c"osd-level", c"0"),
            (c"mute", c"yes"),
            (c"cache", c"no"),
            (c"msg-level", c"all=warn"),
        ];
        for (name, value) in options {
            self.set_option(handle, name, value)?;
        }
        if let Some(threads) = &threads {
            self.set_option(handle, c"vd-lavc-threads", threads.as_c_str())?;
        }
        let api = self.api.as_ref().unwrap();
        let status = unsafe { (api.initialize)(handle.as_ptr()) };
        self.check(status, "initialize")?;
        let status = unsafe { (api.request_logs)(handle.as_ptr(), c"warn".as_ptr()) };
        self.check(status, "request_logs")?;

        let gpu = GpuContext::new(self.display_device.clone())?;
        let signal = Arc::new(UpdateSignal::new());
        let signal_ptr = Arc::as_ptr(&signal) as *mut c_void;
        let mut d3d = D3dInit {
            device: gpu.device().as_raw(),
        };
        let renderer_arg = CString::new(self.config.renderer.as_arg()).unwrap();
        let mut params = vec![Param::string(1, c"d3d11"), Param::value(21, &mut d3d)];
        if api.version >= 0x20007 {
            params.push(Param::string(23, renderer_arg.as_c_str()));
        }
        params.push(Param::END);
        let mut render_raw: Handle = ptr::null_mut();
        let status =
            unsafe { (api.render_create)(&mut render_raw, handle.as_ptr(), params.as_mut_ptr()) };
        self.check(status, "render context create")?;
        let render = NonNull::new(render_raw)
            .ok_or_else(|| PreviewError::Mpv("render context is null".to_owned()))?;
        unsafe { (api.render_callback)(render.as_ptr(), Some(on_update), signal_ptr) };
        self.render = Some(render);
        self.signal = Some(signal);
        self.gpu = Some(gpu);

        let path_cstr = CString::new(path.to_string_lossy().as_ref())
            .map_err(|error| PreviewError::Config(format!("invalid path: {error}")))?;
        let args = [
            c"loadfile".as_ptr(),
            path_cstr.as_ptr(),
            c"replace".as_ptr(),
            c"-1".as_ptr(),
            c"".as_ptr(),
            ptr::null(),
        ];
        let status = unsafe { (api.command)(handle.as_ptr(), args.as_ptr()) };
        self.check(status, "loadfile")?;

        let deadline = Instant::now() + self.config.timeout;
        loop {
            if let Some((token, flag)) = cancel
                && flag.load(std::sync::atomic::Ordering::Relaxed) != token
            {
                return Err(PreviewError::Cancelled);
            }
            let drained = self.drain_events();
            if let Some(fatal) = drained.fatal {
                return Err(PreviewError::Mpv(fatal));
            }
            if drained.loaded > 0 {
                break;
            }
            if Instant::now() >= deadline {
                return Err(PreviewError::Timeout(format!(
                    "libmpv did not load {} in time",
                    path.display()
                )));
            }
            if let Some(signal) = &self.signal {
                signal.wait_timeout(Duration::from_millis(2));
            }
        }

        let duration = self.get_double(c"duration").unwrap_or(0.0);
        let fps = self
            .get_double(c"container-fps")
            .or_else(|| self.get_double(c"estimated-vf-fps"))
            .filter(|fps| fps.is_finite() && *fps > 0.0)
            .unwrap_or(24.0);
        let source_width = self
            .get_int64(c"dwidth")
            .or_else(|| self.get_int64(c"width"))
            .and_then(|value| u32::try_from(value).ok())
            .unwrap_or(0);
        let source_height = self
            .get_int64(c"dheight")
            .or_else(|| self.get_int64(c"height"))
            .and_then(|value| u32::try_from(value).ok())
            .unwrap_or(0);
        let (preview_width, preview_height) =
            fit_preview_size(source_width, source_height, self.config.max_width);
        let info = MediaInfo {
            path: path.to_string_lossy().into_owned(),
            duration_secs: duration,
            fps,
            source_width,
            source_height,
            preview_width,
            preview_height,
            hwdec_current: self.get_string(c"hwdec-current").unwrap_or_default(),
            video_codec: self.get_string(c"video-codec").unwrap_or_default(),
        };
        if self.debug {
            eprintln!(
                "[mpv] loaded {} {}x{} preview={}x{} duration={:.2}s hwdec={}",
                info.path,
                info.source_width,
                info.source_height,
                info.preview_width,
                info.preview_height,
                info.duration_secs,
                info.hwdec_current
            );
        }
        self.info = Some(info.clone());
        // Clear any first frame update pending from load; the first grab seeks first.
        let _ = self.clear_pending_frames();
        Ok(info)
    }

    fn drain_events(&mut self) -> Drained {
        let mut drained = Drained::default();
        let Some(api) = self.api.as_ref() else {
            return drained;
        };
        let Some(handle) = self.handle else {
            return drained;
        };
        loop {
            let event = unsafe { &*(api.wait)(handle.as_ptr(), 0.0) };
            match event.id {
                0 => break,
                1 => {
                    drained.fatal = Some("libmpv shut down".to_owned());
                    break;
                }
                2 if !event.data.is_null() => {
                    let message = unsafe { &*event.data.cast::<LogMessage>() };
                    if !message.text.is_null() {
                        let prefix = if message.prefix.is_null() {
                            String::new()
                        } else {
                            unsafe { CStr::from_ptr(message.prefix) }
                                .to_string_lossy()
                                .into_owned()
                        };
                        let text = unsafe { CStr::from_ptr(message.text) }
                            .to_string_lossy()
                            .trim()
                            .to_owned();
                        if self.debug {
                            eprintln!("[mpv-log] {prefix}: {text}");
                        }
                        if self.logs.len() >= 16 {
                            self.logs.pop_front();
                        }
                        self.logs.push_back(format!("{prefix}: {text}"));
                    }
                }
                7 if !event.data.is_null() => {
                    let end = unsafe { &*event.data.cast::<EndFile>() };
                    if end.reason == 4 {
                        drained.fatal = Some(format!(
                            "end of file with error: {}",
                            api.error_text(end.error)
                        ));
                    }
                }
                8 => drained.loaded += 1,
                21 => drained.restarts += 1,
                24 => drained.fatal = Some("libmpv event queue overflow".to_owned()),
                _ => {}
            }
        }
        drained
    }

    fn get_double(&self, name: &CStr) -> Option<f64> {
        let api = self.api.as_ref()?;
        let handle = self.handle?;
        let mut value = 0.0f64;
        let status = unsafe {
            (api.get_property)(
                handle.as_ptr(),
                name.as_ptr(),
                5,
                ptr::from_mut(&mut value).cast(),
            )
        };
        (status >= 0 && value.is_finite()).then_some(value)
    }

    fn get_int64(&self, name: &CStr) -> Option<i64> {
        let api = self.api.as_ref()?;
        let handle = self.handle?;
        let mut value = 0i64;
        let status = unsafe {
            (api.get_property)(
                handle.as_ptr(),
                name.as_ptr(),
                4,
                ptr::from_mut(&mut value).cast(),
            )
        };
        (status >= 0).then_some(value)
    }

    fn get_flag(&self, name: &CStr) -> Option<bool> {
        let api = self.api.as_ref()?;
        let handle = self.handle?;
        let mut value = 0i32;
        let status = unsafe {
            (api.get_property)(
                handle.as_ptr(),
                name.as_ptr(),
                3,
                ptr::from_mut(&mut value).cast(),
            )
        };
        (status >= 0).then_some(value != 0)
    }

    fn get_string(&self, name: &CStr) -> Option<String> {
        let api = self.api.as_ref()?;
        let handle = self.handle?;
        let value = NonNull::new(unsafe { (api.get_string)(handle.as_ptr(), name.as_ptr()) })?;
        let text = unsafe { CStr::from_ptr(value.as_ptr()) }
            .to_str()
            .ok()
            .map(str::to_owned);
        unsafe { (api.free)(value.as_ptr().cast()) };
        text
    }

    fn render_has_frame(&self) -> Result<bool, PreviewError> {
        let api = self
            .api
            .as_ref()
            .ok_or_else(|| PreviewError::Mpv("API not loaded".to_owned()))?;
        let render = self
            .render
            .ok_or_else(|| PreviewError::Mpv("render context is not open".to_owned()))?;
        let flags = unsafe { (api.render_update)(render.as_ptr()) };
        Ok(flags & 1 != 0)
    }

    fn render_into(&self, texture: &GpuTexture) -> Result<(), PreviewError> {
        let api = self.api.as_ref().unwrap();
        let render = self.render.unwrap();
        let gpu = self.gpu.as_ref().unwrap();
        texture.acquire_producer()?;
        let result = (|| -> Result<(), PreviewError> {
            unsafe {
                gpu.immediate().ClearState();
                let mut target = D3dTarget {
                    texture: texture.raw(),
                };
                let mut params = [Param::value(22, &mut target), Param::END];
                let status = (api.render_frame)(render.as_ptr(), params.as_mut_ptr());
                gpu.immediate().ClearState();
                self.check(status, "render frame")?;
                (api.render_swap)(render.as_ptr());
            }
            Ok(())
        })();
        if result.is_ok() {
            texture.release_producer()?;
        } else {
            let _ = texture.release_producer();
        }
        result
    }

    fn clear_pending_frames(&self) -> Result<(), PreviewError> {
        let Some(api) = self.api.as_ref() else {
            return Ok(());
        };
        let Some(render) = self.render else {
            return Ok(());
        };
        loop {
            let flags = unsafe { (api.render_update)(render.as_ptr()) };
            if flags & 1 == 0 {
                break;
            }
            let mut skip: c_int = 1;
            let mut params = [Param::value(13, &mut skip), Param::END];
            let status = unsafe { (api.render_frame)(render.as_ptr(), params.as_mut_ptr()) };
            self.check(status, "skip pending frame")?;
            unsafe { (api.render_swap)(render.as_ptr()) };
        }
        Ok(())
    }

    fn send_seek(&self, target: f64, mode: SeekMode) -> Result<(), PreviewError> {
        let api = self
            .api
            .as_ref()
            .ok_or_else(|| PreviewError::Mpv("API not loaded".to_owned()))?;
        let handle = self
            .handle
            .ok_or_else(|| PreviewError::Mpv("no mpv handle".to_owned()))?;
        let time_arg = CString::new(format!("{target:.6}")).unwrap();
        let mode_arg = CString::new(mode.as_arg()).unwrap();
        let args = [
            c"seek".as_ptr(),
            time_arg.as_ptr(),
            mode_arg.as_ptr(),
            ptr::null(),
        ];
        let status = unsafe { (api.command)(handle.as_ptr(), args.as_ptr()) };
        self.check(status, "seek")
    }
}

impl FrameProducer for MpvProducer {
    fn open(&mut self, path: &Path) -> Result<MediaInfo, PreviewError> {
        self.open_inner(path, None)
    }

    fn open_cancellable(
        &mut self,
        path: &Path,
        token: u64,
        cancel: &CancelFlag,
    ) -> Result<MediaInfo, PreviewError> {
        if self.is_open() {
            self.close();
        }
        match self.open_inner(path, Some((token, cancel))) {
            Ok(info) => Ok(info),
            Err(error) => {
                self.close();
                Err(error)
            }
        }
    }

    fn info(&self) -> Option<&MediaInfo> {
        self.info.as_ref()
    }

    fn grab(
        &mut self,
        target_secs: f64,
        mode: SeekMode,
        generation: u64,
        cancel: &CancelFlag,
    ) -> Result<GrabOutcome, PreviewError> {
        let info = self
            .info
            .clone()
            .ok_or_else(|| PreviewError::Mpv("no media loaded".to_owned()))?;
        let gpu = self
            .gpu
            .clone()
            .ok_or_else(|| PreviewError::Mpv("no GPU context".to_owned()))?;
        let duration = info.duration_secs;
        let target = if duration > 0.0 {
            target_secs.clamp(0.0, (duration - 0.05).max(0.0))
        } else {
            target_secs.max(0.0)
        };

        let pre = self.drain_events();
        if let Some(fatal) = pre.fatal {
            return Err(PreviewError::Mpv(fatal));
        }
        self.clear_pending_frames()?;
        let started = Instant::now();
        self.send_seek(target, mode)?;

        let deadline = started + self.config.timeout;
        let mut restart = false;
        loop {
            if cancel.load(std::sync::atomic::Ordering::Relaxed) != generation {
                return Ok(GrabOutcome::Cancelled);
            }
            let drained = self.drain_events();
            if let Some(fatal) = drained.fatal {
                return Err(PreviewError::Mpv(fatal));
            }
            if drained.restarts > 0 {
                restart = true;
            }
            // libmpv can render an intermediate keyframe while the seek is still
            // running and already report the target `time-pos`. Accept a frame
            // only after PLAYBACK_RESTART and a cleared `seeking` flag.
            let ready = restart && !self.get_flag(c"seeking").unwrap_or(false);
            if ready {
                let texture =
                    GpuTexture::new(Arc::clone(&gpu), info.preview_width, info.preview_height)?;
                self.render_into(&texture)?;
                let pts = self.get_double(c"time-pos");
                if self.debug {
                    eprintln!(
                        "[mpv] mode={mode:?} target={target:.3} pts={pts:?} restart={restart} elapsed={:.1}ms",
                        started.elapsed().as_secs_f64() * 1000.0
                    );
                }
                if cancel.load(std::sync::atomic::Ordering::Relaxed) != generation {
                    return Ok(GrabOutcome::Cancelled);
                }
                if mode == SeekMode::Exact
                    && let Some(pts) = pts
                {
                    let tolerance = 1.5 / info.fps.max(1.0) + 0.002;
                    if (pts - target).abs() > tolerance {
                        return Err(PreviewError::Mpv(format!(
                            "exact seek to {target:.3}s landed on {pts:.3}s"
                        )));
                    }
                }
                return Ok(GrabOutcome::Frame(GrabbedFrame {
                    requested_secs: target,
                    pts_secs: pts,
                    width: info.preview_width,
                    height: info.preview_height,
                    grab_ms: started.elapsed().as_secs_f64() * 1000.0,
                    gpu: Some(texture),
                }));
            }
            // Acknowledge intermediate frames without drawing them so libmpv
            // does not wait on the render context while the seek settles.
            if self.render_has_frame()? {
                self.clear_pending_frames()?;
            }
            if Instant::now() >= deadline {
                return Err(PreviewError::Timeout(format!(
                    "seek to {target:.3}s with mode {mode:?} timed out"
                )));
            }
            if let Some(signal) = &self.signal {
                signal.wait_timeout(Duration::from_millis(2));
            }
        }
    }

    fn close(&mut self) {
        if let (Some(api), Some(render)) = (self.api.as_ref(), self.render.take()) {
            unsafe {
                (api.render_callback)(render.as_ptr(), None, ptr::null_mut());
                (api.render_free)(render.as_ptr());
            }
        }
        if let (Some(api), Some(handle)) = (self.api.as_ref(), self.handle.take()) {
            unsafe { (api.destroy)(handle.as_ptr()) };
        }
        self.signal = None;
        self.gpu = None;
        self.info = None;
        self.api = None;
        self.logs.clear();
    }

    fn is_open(&self) -> bool {
        self.handle.is_some()
    }
}

impl Drop for MpvProducer {
    fn drop(&mut self) {
        self.close();
    }
}
