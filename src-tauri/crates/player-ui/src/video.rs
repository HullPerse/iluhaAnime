use crate::{Trace, stage};
use async_channel::Sender;
use gpui::{DirectXSource, GpuCanvasContext, SurfaceSource};
use gpui_windows::DirectXRenderer;
use iluha_native_player::{
    PlaybackState,
    ui_host::{Command, CommandSender, Engine, RenderContext, Worker},
};
use std::{
    ffi::c_void,
    os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle, RawHandle},
    sync::{Arc, Condvar, Mutex},
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};
use windows::{
    Win32::{
        Foundation::{HANDLE, HMODULE, WAIT_TIMEOUT},
        Graphics::{
            Direct3D::D3D_DRIVER_TYPE_UNKNOWN,
            Direct3D11::*,
            Dxgi::Common::*,
            Dxgi::{
                DXGI_SHARED_RESOURCE_READ, DXGI_SHARED_RESOURCE_WRITE, IDXGIAdapter, IDXGIDevice,
                IDXGIKeyedMutex, IDXGIResource1,
            },
        },
    },
    core::Interface,
};

const MUTEX_KEY: u64 = 0;
const ACQUIRE_TIMEOUT_MS: u32 = 50;

pub(super) struct Texture {
    pub(super) size: (u32, u32),
    pub(super) buffer: ID3D11Texture2D,
    pub(super) view: ID3D11ShaderResourceView,
}

impl Texture {
    pub(super) fn new(device: &ID3D11Device, size: (u32, u32)) -> Result<Self, String> {
        let desc = D3D11_TEXTURE2D_DESC {
            Width: size.0,
            Height: size.1,
            MipLevels: 1,
            ArraySize: 1,
            Format: DXGI_FORMAT_R8G8B8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC {
                Count: 1,
                Quality: 0,
            },
            Usage: D3D11_USAGE_DEFAULT,
            BindFlags: (D3D11_BIND_RENDER_TARGET
                | D3D11_BIND_SHADER_RESOURCE
                | D3D11_BIND_UNORDERED_ACCESS)
                .0 as u32,
            ..Default::default()
        };
        let mut buffer = None;
        unsafe { device.CreateTexture2D(&desc, None, Some(&mut buffer)) }
            .map_err(|error| error.to_string())?;
        let buffer = buffer.ok_or("D3D11 did not allocate a texture")?;
        let mut view = None;
        unsafe { device.CreateShaderResourceView(&buffer, None, Some(&mut view)) }
            .map_err(|error| error.to_string())?;
        Ok(Self {
            size,
            buffer,
            view: view.ok_or("D3D11 did not allocate a resource view")?,
        })
    }
}

/// A GPUI-owned texture opened by the render device through a shared handle.
struct SharedTexture {
    texture: ID3D11Texture2D,
    mutex: IDXGIKeyedMutex,
    handle: OwnedHandle,
    width: u32,
    height: u32,
}

impl SharedTexture {
    fn new(device: &ID3D11Device, width: u32, height: u32) -> Result<Self, String> {
        let desc = D3D11_TEXTURE2D_DESC {
            Width: width,
            Height: height,
            MipLevels: 1,
            ArraySize: 1,
            Format: DXGI_FORMAT_R8G8B8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC {
                Count: 1,
                Quality: 0,
            },
            Usage: D3D11_USAGE_DEFAULT,
            BindFlags: (D3D11_BIND_RENDER_TARGET
                | D3D11_BIND_SHADER_RESOURCE
                | D3D11_BIND_UNORDERED_ACCESS)
                .0 as u32,
            MiscFlags: (D3D11_RESOURCE_MISC_SHARED_NTHANDLE.0
                | D3D11_RESOURCE_MISC_SHARED_KEYEDMUTEX.0) as u32,
            ..Default::default()
        };
        let mut texture = None;
        unsafe { device.CreateTexture2D(&desc, None, Some(&mut texture)) }
            .map_err(|error| format!("video shared texture: {error}"))?;
        let texture = texture.ok_or("D3D11 did not allocate the shared video texture")?;
        let mutex: IDXGIKeyedMutex = texture
            .cast()
            .map_err(|error| format!("video shared keyed mutex: {error}"))?;
        let resource: IDXGIResource1 = texture
            .cast()
            .map_err(|error| format!("video shared resource: {error}"))?;
        let access = DXGI_SHARED_RESOURCE_READ.0 | DXGI_SHARED_RESOURCE_WRITE.0;
        let handle = unsafe { resource.CreateSharedHandle(None, access, None) }
            .map_err(|error| format!("video shared handle: {error}"))?;
        let handle = unsafe { OwnedHandle::from_raw_handle(handle.0 as RawHandle) };
        Ok(Self {
            texture,
            mutex,
            handle,
            width,
            height,
        })
    }

    fn handle(&self) -> HANDLE {
        HANDLE(self.handle.as_raw_handle())
    }
}

/// The render device's import, which keeps the GPUI allocation alive.
struct RenderSlot {
    owner: Arc<SharedTexture>,
    texture: ID3D11Texture2D,
    mutex: IDXGIKeyedMutex,
}

impl RenderSlot {
    fn open(device: &ID3D11Device, owner: Arc<SharedTexture>) -> Result<Self, String> {
        let device1: ID3D11Device1 = device
            .cast()
            .map_err(|error| format!("video import device: {error}"))?;
        let texture: ID3D11Texture2D = unsafe { device1.OpenSharedResource1(owner.handle()) }
            .map_err(|error| format!("video shared texture open: {error}"))?;
        let mutex: IDXGIKeyedMutex = texture
            .cast()
            .map_err(|error| format!("video imported keyed mutex: {error}"))?;
        Ok(Self {
            owner,
            texture,
            mutex,
        })
    }
}

// AcquireSync reports timeout and abandoned ownership as positive HRESULTs.
fn acquire(mutex: &IDXGIKeyedMutex, timeout_ms: u32) -> Result<bool, String> {
    let status =
        unsafe { (Interface::vtable(mutex).AcquireSync)(mutex.as_raw(), MUTEX_KEY, timeout_ms) };
    match status.0 {
        0 => Ok(true),
        code if code == WAIT_TIMEOUT.0 as i32 => Ok(false),
        _ => Err(format!("video keyed mutex acquire: {status:?}")),
    }
}

fn release(mutex: &IDXGIKeyedMutex) -> Result<(), String> {
    unsafe { mutex.ReleaseSync(MUTEX_KEY) }
        .map_err(|error| format!("video keyed mutex release: {error}"))
}

struct BridgeState {
    requested: (u32, u32),
    stop: bool,
    closing: bool,
    wake_seq: u64,
    generation: u64,
    frame: Option<Arc<SharedTexture>>,
    error: Option<String>,
}

struct Bridge {
    state: Mutex<BridgeState>,
    cv: Condvar,
}

impl Bridge {
    fn new(size: (u32, u32)) -> Arc<Self> {
        Arc::new(Self {
            state: Mutex::new(BridgeState {
                requested: size,
                stop: false,
                closing: false,
                wake_seq: 0,
                generation: 0,
                frame: None,
                error: None,
            }),
            cv: Condvar::new(),
        })
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, BridgeState> {
        self.state.lock().unwrap_or_else(|error| error.into_inner())
    }

    fn set_size(&self, size: (u32, u32)) {
        let mut state = self.lock();
        if state.requested != size {
            state.requested = size;
            self.cv.notify_all();
        }
    }

    fn stop(&self) {
        let mut state = self.lock();
        state.closing = true;
        state.stop = true;
        self.cv.notify_all();
    }
}

unsafe extern "C" fn render_wake(data: *mut c_void) {
    if data.is_null() {
        return;
    }
    let bridge = unsafe { &*data.cast::<Bridge>() };
    let mut state = bridge.lock();
    state.wake_seq = state.wake_seq.wrapping_add(1);
    bridge.cv.notify_all();
}

struct RenderArgs {
    adapter: IDXGIAdapter,
    display_device: ID3D11Device,
    bridge: Arc<Bridge>,
    engine: Arc<Engine>,
    sender: CommandSender,
    media: String,
    resume: Option<PlaybackState>,
    trace: Trace,
    started: Instant,
    wake: Sender<()>,
}

impl RenderArgs {
    fn run(self) -> Result<(), String> {
        if self.bridge.lock().closing {
            return Ok(());
        }
        stage(self.trace, self.started, "render_thread_start");
        let (mut device, mut immediate) = (None, None);
        unsafe {
            D3D11CreateDevice(
                &self.adapter,
                D3D_DRIVER_TYPE_UNKNOWN,
                HMODULE::default(),
                D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                None,
                D3D11_SDK_VERSION,
                Some(&mut device),
                None,
                Some(&mut immediate),
            )
        }
        .map_err(|error| format!("video render D3D11 device: {error}"))?;
        let device = device.ok_or("video render D3D11 device is null")?;
        let immediate = immediate.ok_or("video render D3D11 immediate context is null")?;
        let wake_data = (Arc::as_ptr(&self.bridge) as *const c_void).cast_mut();
        let render = unsafe {
            RenderContext::new(
                Arc::clone(&self.engine),
                device.as_raw(),
                Some(c"gpu-next"),
                Some(render_wake),
                wake_data,
            )?
        };
        stage(self.trace, self.started, "mpv_render_context_ready");
        {
            let state = self.bridge.lock();
            if state.closing {
                return Ok(());
            }
            self.sender.send(Command::Open {
                file: self.media,
                resume: self.resume,
            })?;
        }
        let mut slots: [Option<RenderSlot>; 2] = [None, None];
        let mut next_slot = 0usize;
        let mut last_size = (0u32, 0u32);
        let mut rendered_any = false;
        let mut last_render_wake = 0u64;
        let mut pending = false;
        let result = loop {
            let (stop, requested, wake_seq) = {
                let state = self.bridge.lock();
                (state.stop, state.requested, state.wake_seq)
            };
            if stop {
                break Ok(());
            }
            if wake_seq != last_render_wake {
                pending |= render.frame_pending();
                last_render_wake = wake_seq;
            }
            let resize = rendered_any && requested != last_size;
            if pending || resize {
                let (width, height) = requested;
                if width == 0 || height == 0 {
                    let _ = self
                        .bridge
                        .cv
                        .wait_timeout(self.bridge.lock(), Duration::from_millis(50));
                    continue;
                }
                if slots[0].is_none() || last_size != (width, height) {
                    // Keep the shared allocations on the GPUI device. Opening
                    // render-owned allocations on GPUI retained VRAM after close.
                    let open_slot = || {
                        let owner = SharedTexture::new(&self.display_device, width, height)?;
                        RenderSlot::open(&device, Arc::new(owner)).map(Some)
                    };
                    slots = [open_slot()?, open_slot()?];
                    last_size = (width, height);
                    next_slot = 0;
                }
                let slot_index = next_slot;
                let slot = slots[slot_index]
                    .as_ref()
                    .expect("shared texture allocated");
                if unsafe { device.GetDeviceRemovedReason() }.is_err() {
                    break Err("video render D3D11 device removed".into());
                }
                if !acquire(&slot.mutex, ACQUIRE_TIMEOUT_MS)? {
                    let _ = self
                        .bridge
                        .cv
                        .wait_timeout(self.bridge.lock(), Duration::from_millis(2));
                    continue;
                }
                let draw_started = Instant::now();
                unsafe { immediate.ClearState() };
                let drawn = unsafe { render.draw(slot.texture.as_raw()) };
                unsafe { immediate.ClearState() };
                let draw_us = draw_started.elapsed().as_micros();
                if drawn.is_ok() {
                    render.swap();
                }
                let released = release(&slot.mutex);
                if let Err(error) = drawn {
                    break Err(error);
                }
                if let Err(error) = released {
                    break Err(error);
                }
                if pending {
                    if !rendered_any {
                        stage(self.trace, self.started, "first_video_drawn");
                    }
                    rendered_any = true;
                    if self.trace.state {
                        println!("video_update_us={}", self.started.elapsed().as_micros());
                        println!("video_draw_us={draw_us}");
                    }
                }
                let previous = {
                    let mut state = self.bridge.lock();
                    state.generation = state.generation.wrapping_add(1);
                    state.error = None;
                    state.frame.replace(Arc::clone(&slot.owner))
                };
                drop(previous);
                next_slot = slot_index ^ 1;
                let _ = self.wake.try_send(());
                if pending {
                    pending = false;
                }
            } else {
                let state = self.bridge.lock();
                let _state = self.bridge.cv.wait_while(state, |state| {
                    !state.stop && state.wake_seq == wake_seq && state.requested == requested
                });
            }
        };
        drop(render);
        result
    }
}

fn render_thread(args: RenderArgs) {
    let bridge = Arc::clone(&args.bridge);
    let wake = args.wake.clone();
    let result = args.run();
    {
        let mut state = bridge.lock();
        if let Err(error) = result
            && !state.stop
        {
            state.error = Some(error);
        }
        bridge.cv.notify_all();
    }
    let _ = wake.try_send(());
}

struct DisplaySurface {
    owner: Arc<SharedTexture>,
    local: Texture,
}

struct RenderSession {
    device: ID3D11Device,
    bridge: Arc<Bridge>,
    thread: Option<JoinHandle<()>>,
    surfaces: std::collections::VecDeque<DisplaySurface>,
    painted: Option<Arc<SharedTexture>>,
    seen_generation: u64,
    requested_size: (u32, u32),
}

impl RenderSession {
    fn painted_surface(&self, device: &ID3D11Device) -> Option<&DisplaySurface> {
        if &self.device != device {
            return None;
        }
        let shared = self.painted.as_ref()?;
        self.surfaces
            .iter()
            .find(|surface| Arc::ptr_eq(&surface.owner, shared))
    }
}

impl RenderSession {
    fn spawn(
        device: ID3D11Device,
        size: (u32, u32),
        engine: Arc<Engine>,
        sender: CommandSender,
        media: String,
        resume: Option<PlaybackState>,
        trace: Trace,
        started: Instant,
        wake: Sender<()>,
    ) -> Result<Self, String> {
        let bridge = Bridge::new(size);
        let adapter = device
            .cast::<IDXGIDevice>()
            .and_then(|dxgi| unsafe { dxgi.GetAdapter() })
            .map_err(|error| format!("video render adapter: {error}"))?;
        let args = RenderArgs {
            adapter,
            display_device: device.clone(),
            bridge: Arc::clone(&bridge),
            engine,
            sender,
            media,
            resume,
            trace,
            started,
            wake,
        };
        let thread = thread::Builder::new()
            .name("video-render".into())
            .spawn(move || render_thread(args))
            .map_err(|error| format!("spawn video render thread: {error}"))?;
        Ok(Self {
            device,
            bridge,
            thread: Some(thread),
            surfaces: std::collections::VecDeque::new(),
            painted: None,
            seen_generation: 0,
            requested_size: size,
        })
    }

    fn request_size(&mut self, size: (u32, u32)) {
        if self.requested_size != size {
            self.requested_size = size;
            self.bridge.set_size(size);
        }
    }

    fn stop(&mut self) -> Option<JoinHandle<()>> {
        self.bridge.stop();
        self.thread.take()
    }
}

pub(super) struct ClosingVideo {
    bridge: Arc<Bridge>,
    thread: Option<JoinHandle<()>>,
}

impl Drop for ClosingVideo {
    fn drop(&mut self) {
        self.bridge.stop();
        if let Some(thread) = self.thread.take() {
            join_render_thread(thread);
        }
    }
}

pub struct Video {
    session: Option<RenderSession>,
    fresh_frames: u64,
    media: String,
    resume: Option<PlaybackState>,
    trace: Trace,
    started: Instant,
}

impl Video {
    pub fn new(
        media: String,
        resume: Option<PlaybackState>,
        trace: Trace,
        started: Instant,
    ) -> Self {
        Self {
            session: None,
            fresh_frames: 0,
            media,
            resume,
            trace,
            started,
        }
    }

    pub(super) fn display_device(&self) -> Option<ID3D11Device> {
        self.session.as_ref().map(|session| session.device.clone())
    }

    pub fn has_frame(&self) -> bool {
        self.fresh_frames > 0
    }

    pub(super) fn paint_loupe(&self, gpu: &mut GpuCanvasContext<'_, '_>) {
        if !self.has_frame() {
            return;
        }
        let Some(session) = self.session.as_ref() else {
            return;
        };
        let Some(device) = gpu.try_device::<DirectXRenderer>() else {
            return;
        };
        if let Some(surface) = session.painted_surface(&device) {
            gpu.paint_surface(SurfaceSource::DirectX(DirectXSource::View(
                surface.local.view.clone(),
            )));
        }
    }

    pub(super) fn close(&mut self, worker: &Worker) -> Option<ClosingVideo> {
        println!("composited_updates={}", self.fresh_frames);
        let mut session = self.session.take();
        if let Some(session) = session.as_ref() {
            // Serialize Stop with the startup Open. Keep the render context live
            // until the worker has acknowledged Stop.
            let mut state = session.bridge.lock();
            state.closing = true;
            if let Err(error) = worker.send(Command::Stop) {
                eprintln!("video stop request: {error}");
                state.stop = true;
                session.bridge.cv.notify_all();
            }
        }
        let session = session.as_mut()?;
        Some(ClosingVideo {
            bridge: Arc::clone(&session.bridge),
            thread: session.thread.take(),
        })
    }

    pub(super) fn device_changed(&self, gpu: &mut GpuCanvasContext<'_, '_>) -> bool {
        self.session.as_ref().is_some_and(|session| {
            gpu.try_device::<DirectXRenderer>()
                .is_some_and(|device| session.device != device)
        })
    }

    pub fn paint(
        &mut self,
        gpu: &mut GpuCanvasContext<'_, '_>,
        engine: &Arc<Engine>,
        worker: &Worker,
        wakeup: &Sender<()>,
    ) -> Result<bool, String> {
        let device = gpu
            .try_device::<DirectXRenderer>()
            .ok_or("GPUI window has no D3D11 device")?;
        if self
            .session
            .as_ref()
            .is_some_and(|session| session.device != device)
        {
            return Ok(true);
        }
        if unsafe { device.GetDeviceRemovedReason() }.is_err() {
            return Ok(false);
        }
        let bounds = gpu.bounds().size;
        let scale = gpu.scale_factor();
        let size = (
            (f32::from(bounds.width) * scale).round() as u32,
            (f32::from(bounds.height) * scale).round() as u32,
        );
        if size.0 == 0 || size.1 == 0 {
            return Ok(false);
        }
        if self.session.is_none() {
            stage(self.trace, self.started, "first_canvas");
            let sender = worker.command_sender()?;
            self.session = Some(RenderSession::spawn(
                device.clone(),
                size,
                Arc::clone(engine),
                sender,
                self.media.clone(),
                self.resume.take(),
                self.trace,
                self.started,
                wakeup.clone(),
            )?);
        }
        let session = self
            .session
            .as_mut()
            .expect("video render session initialized");
        session.request_size(size);
        let (generation, frame, error) = {
            let state = session.bridge.lock();
            (state.generation, state.frame.clone(), state.error.clone())
        };
        if let Some(error) = error {
            return Err(error);
        }
        if let Some(shared) = frame
            && generation != session.seen_generation
        {
            let index = if let Some(index) = session
                .surfaces
                .iter()
                .position(|surface| Arc::ptr_eq(&surface.owner, &shared))
            {
                index
            } else {
                let local = Texture::new(&device, (shared.width, shared.height))?;
                session.surfaces.push_back(DisplaySurface {
                    owner: Arc::clone(&shared),
                    local,
                });
                while session.surfaces.len() > 2 {
                    session.surfaces.pop_front();
                }
                session.surfaces.len() - 1
            };
            let copied = {
                let surface = &session.surfaces[index];
                let immediate =
                    unsafe { device.GetImmediateContext() }.map_err(|error| error.to_string())?;
                if acquire(&surface.owner.mutex, 0)? {
                    unsafe {
                        immediate.CopyResource(&surface.local.buffer, &surface.owner.texture)
                    };
                    release(&surface.owner.mutex)?;
                    true
                } else {
                    false
                }
            };
            if copied {
                session.bridge.cv.notify_all();
                session.seen_generation = generation;
                session.painted = Some(shared);
                if self.fresh_frames == 0 {
                    println!("first_frame_composited");
                }
                self.fresh_frames += 1;
            }
        }
        if self.fresh_frames > 0
            && let Some(surface) = session.painted_surface(&device)
        {
            gpu.paint_surface(SurfaceSource::DirectX(DirectXSource::View(
                surface.local.view.clone(),
            )));
        }
        Ok(false)
    }
}

impl Drop for Video {
    fn drop(&mut self) {
        if let Some(thread) = self.session.as_mut().and_then(RenderSession::stop) {
            join_render_thread(thread);
        }
    }
}

pub(super) fn join_render_thread(thread: JoinHandle<()>) {
    if thread.join().is_err() {
        eprintln!("video render thread panicked");
    }
}
