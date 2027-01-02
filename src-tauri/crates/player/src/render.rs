use crate::controls::{BUTTONS, Control};
use crate::engine::{Engine, RenderContext};
use crate::state::PlaybackState;
use crate::timeline::{HINT_HEIGHT, Layout, TimelineFrame, TimelineUi, rect};
use std::ffi::c_void;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Instant;
use windows::Win32::Foundation::{
    HANDLE, HMODULE, HWND, LPARAM, WAIT_OBJECT_0, WAIT_TIMEOUT, WPARAM,
};
use windows::Win32::Graphics::Direct2D::Common::*;
use windows::Win32::Graphics::Direct2D::*;
use windows::Win32::Graphics::Direct3D::*;
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::DirectWrite::*;
use windows::Win32::Graphics::Dxgi::Common::*;
use windows::Win32::Graphics::Dxgi::*;
use windows::Win32::System::Threading::{CreateEventW, INFINITE, SetEvent, WaitForMultipleObjects};
use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_APP};
use windows::core::{HRESULT, Interface, w};
use windows_numerics::Vector2;

pub const READY: u32 = WM_APP + 3;
pub const DONE: u32 = WM_APP + 4;

pub enum RenderFault {
    DeviceLost {
        code: HRESULT,
        checkpoint: Box<PlaybackState>,
    },
    Other(String),
}

fn device_lost(code: HRESULT) -> bool {
    matches!(
        code,
        DXGI_ERROR_DEVICE_REMOVED
            | DXGI_ERROR_DEVICE_RESET
            | DXGI_ERROR_DEVICE_HUNG
            | DXGI_ERROR_DRIVER_INTERNAL_ERROR
            | windows::Win32::Foundation::D2DERR_RECREATE_TARGET
    )
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Geometry {
    pub width: u32,
    pub height: u32,
    pub dpi: u32,
}

struct Requests {
    wake: Signal,
    geometry: Mutex<Option<Geometry>>,
    timeline: Mutex<TimelineUi>,
    stop: AtomicBool,
    #[cfg(feature = "recovery-probe")]
    injected_loss: AtomicBool,
}

pub struct Renderer {
    requests: Arc<Requests>,
    thread: Option<JoinHandle<Result<(), RenderFault>>>,
}

impl Renderer {
    pub fn start(
        window: HWND,
        engine: Arc<Engine>,
        geometry: Option<Geometry>,
        checkpoint: impl Fn() -> PlaybackState + Send + 'static,
    ) -> Result<Self, Box<dyn std::error::Error>> {
        let requests = Arc::new(Requests {
            wake: Signal::new()?,
            geometry: Mutex::new(geometry),
            timeline: Mutex::new(TimelineUi::default()),
            stop: AtomicBool::new(false),
            #[cfg(feature = "recovery-probe")]
            injected_loss: AtomicBool::new(false),
        });
        let input = Arc::clone(&requests);
        let window = window.0 as isize;
        let thread = thread::Builder::new()
            .name("player-render".into())
            .spawn(move || {
                let window = HWND(window as *mut c_void);
                let _completion = Completion(window);
                run(window, engine, input, geometry, checkpoint)
            })?;
        Ok(Self {
            requests,
            thread: Some(thread),
        })
    }

    pub fn resize(&self, geometry: Option<Geometry>) {
        *self
            .requests
            .geometry
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner) = geometry;
        self.requests.wake.set();
    }

    pub fn stop(&self) {
        self.requests.stop.store(true, Ordering::Release);
        self.requests.wake.set();
    }

    pub fn timeline(&self, timeline: TimelineUi) {
        let mut current = self
            .requests
            .timeline
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if *current != timeline {
            *current = timeline;
            self.wake();
        }
    }

    pub fn wake(&self) {
        self.requests.wake.set();
    }

    #[cfg(feature = "recovery-probe")]
    pub fn inject_loss(&self) {
        self.requests.injected_loss.store(true, Ordering::Release);
        self.requests.wake.set();
    }

    pub fn finish(&mut self) -> Result<(), RenderFault> {
        self.thread.take().map_or(Ok(()), |thread| {
            thread.join().map_err(|_| {
                RenderFault::Other("Render thread terminated unexpectedly".to_owned())
            })?
        })
    }
}

impl Drop for Renderer {
    fn drop(&mut self) {
        self.stop();
        let _ = self.finish();
    }
}

struct Completion(HWND);

impl Drop for Completion {
    fn drop(&mut self) {
        unsafe {
            let _ = PostMessageW(Some(self.0), DONE, WPARAM(0), LPARAM(0));
        }
    }
}

fn run(
    window: HWND,
    engine: Arc<Engine>,
    input: Arc<Requests>,
    initial: Option<Geometry>,
    checkpoint: impl Fn() -> PlaybackState,
) -> Result<(), RenderFault> {
    let initial = initial.unwrap_or(Geometry {
        width: 1,
        height: 1,
        dpi: 96,
    });
    let mut surface = Surface::new(window, engine, initial, &input.wake)
        .map_err(|error| RenderFault::Other(error.to_string()))?;
    unsafe { PostMessageW(Some(window), READY, WPARAM(0), LPARAM(0)) }
        .map_err(|error| RenderFault::Other(error.to_string()))?;
    let mut previous = Some(initial);
    let mut previous_timeline = None;
    let mut presented = 0u64;
    while !input.stop.load(Ordering::Acquire) {
        #[cfg(feature = "recovery-probe")]
        if input.injected_loss.swap(false, Ordering::AcqRel) {
            surface.removal.event.set();
        }
        let geometry = *input
            .geometry
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut timeout = INFINITE;
        if let Some(size) = geometry {
            let changed = geometry != previous;
            if changed {
                surface
                    .resize(size)
                    .map_err(|error| surface.fault(error, &checkpoint))?;
            }
            let ui = *input
                .timeline
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            let timeline = Layout::new(size).filter(|_| !ui.fullscreen).map(|layout| {
                let state = checkpoint();
                let now = Instant::now();
                let frame = ui.frame(&state, layout, now);
                if ui.target.is_some_and(|target| target.pending(&state, now))
                    || (frame.enabled && state.paused == Some(false) && !state.seeking)
                {
                    timeout = 80;
                }
                (layout, frame)
            });
            let frame = timeline.map(|(_, frame)| frame);
            if surface
                .draw(
                    changed || (presented > 0 && frame != previous_timeline),
                    timeline,
                )
                .map_err(|error| surface.fault(error, &checkpoint))?
            {
                if presented == 0 {
                    println!("first_frame_submitted");
                }
                presented += 1;
            }
            previous_timeline = frame;
        } else if surface.render.frame_pending() {
            surface
                .render
                .skip()
                .map_err(|error| surface.fault(error.into(), &checkpoint))?;
            surface.render.swap();
        }
        previous = geometry;
        let result = unsafe {
            WaitForMultipleObjects(
                &[surface.removal.event.handle(), input.wake.handle()],
                false,
                timeout,
            )
        };
        if result == WAIT_OBJECT_0 {
            let code = unsafe { surface.device.GetDeviceRemovedReason() }
                .err()
                .map_or(DXGI_ERROR_DEVICE_REMOVED, |error| error.code());
            return Err(RenderFault::DeviceLost {
                code,
                checkpoint: Box::new(checkpoint()),
            });
        }
        if result.0 != WAIT_OBJECT_0.0 + 1 && result != WAIT_TIMEOUT {
            return Err(RenderFault::Other(
                windows::core::Error::from_thread().to_string(),
            ));
        }
    }
    println!("presented_updates={presented}");
    Ok(())
}

unsafe extern "C" fn wake(data: *mut c_void) {
    unsafe { &*data.cast::<Signal>() }.set();
}

struct Signal(OwnedHandle);

impl Signal {
    fn new() -> windows::core::Result<Self> {
        let handle = unsafe { CreateEventW(None, false, false, None)? };
        Ok(Self(unsafe { OwnedHandle::from_raw_handle(handle.0) }))
    }

    fn set(&self) {
        unsafe {
            let _ = SetEvent(self.handle());
        }
    }

    fn handle(&self) -> HANDLE {
        HANDLE(self.0.as_raw_handle())
    }
}

struct DeviceRemoval {
    device: ID3D11Device4,
    event: Signal,
    cookie: u32,
}

impl DeviceRemoval {
    fn new(device: &ID3D11Device) -> windows::core::Result<Self> {
        let device: ID3D11Device4 = device.cast()?;
        let event = Signal::new()?;
        let cookie = unsafe { device.RegisterDeviceRemovedEvent(event.handle())? };
        Ok(Self {
            device,
            event,
            cookie,
        })
    }
}

impl Drop for DeviceRemoval {
    fn drop(&mut self) {
        unsafe {
            self.device.UnregisterDeviceRemoved(self.cookie);
        }
    }
}

pub struct Surface {
    render: RenderContext,
    target: Option<Target>,
    swapchain: IDXGISwapChain1,
    immediate: ID3D11DeviceContext,
    device: ID3D11Device,
    overlay: Overlay,
    removal: DeviceRemoval,
}

impl Surface {
    fn new(
        window: HWND,
        engine: Arc<Engine>,
        size: Geometry,
        wakeup: &Signal,
    ) -> Result<Self, Box<dyn std::error::Error>> {
        let (device, immediate) = create_device()?;
        let dxgi_device: IDXGIDevice = device.cast()?;
        let adapter = unsafe { dxgi_device.GetAdapter()? };
        let factory: IDXGIFactory2 = unsafe { adapter.GetParent()? };
        let desc = DXGI_SWAP_CHAIN_DESC1 {
            Width: size.width,
            Height: size.height,
            Format: DXGI_FORMAT_R8G8B8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC {
                Count: 1,
                Quality: 0,
            },
            BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT
                | DXGI_USAGE_SHADER_INPUT
                | DXGI_USAGE_UNORDERED_ACCESS,
            BufferCount: 2,
            SwapEffect: DXGI_SWAP_EFFECT_FLIP_DISCARD,
            AlphaMode: DXGI_ALPHA_MODE_IGNORE,
            ..Default::default()
        };
        let swapchain = unsafe {
            let swapchain = factory.CreateSwapChainForHwnd(&device, window, &desc, None, None)?;
            factory.MakeWindowAssociation(window, DXGI_MWA_NO_ALT_ENTER)?;
            swapchain
        };
        let overlay = Overlay::new()?;
        let removal = DeviceRemoval::new(&device)?;
        let render = unsafe {
            RenderContext::new(
                engine,
                device.as_raw(),
                Some(c"gpu-next"),
                Some(wake),
                ptr::from_ref(wakeup).cast_mut().cast(),
            )?
        };
        let target = Some(Target::new(&swapchain, &overlay, size.dpi)?);
        Ok(Self {
            render,
            target,
            swapchain,
            immediate,
            device,
            overlay,
            removal,
        })
    }

    fn fault(
        &self,
        error: Box<dyn std::error::Error>,
        checkpoint: impl Fn() -> PlaybackState,
    ) -> RenderFault {
        let reported = unsafe { self.device.GetDeviceRemovedReason() }
            .err()
            .map(|error| error.code());
        let returned = error
            .downcast_ref::<windows::core::Error>()
            .map(|error| error.code());
        if let Some(code) = reported
            .filter(|code| device_lost(*code))
            .or_else(|| returned.filter(|code| device_lost(*code)))
        {
            return RenderFault::DeviceLost {
                code,
                checkpoint: Box::new(checkpoint()),
            };
        }
        RenderFault::Other(error.to_string())
    }

    pub fn resize(&mut self, size: Geometry) -> Result<(), Box<dyn std::error::Error>> {
        self.target.take();
        unsafe {
            self.immediate.ClearState();
            self.immediate.Flush();
            self.swapchain.ResizeBuffers(
                0,
                size.width,
                size.height,
                DXGI_FORMAT_UNKNOWN,
                DXGI_SWAP_CHAIN_FLAG(0),
            )?;
        }
        self.target = Some(Target::new(&self.swapchain, &self.overlay, size.dpi)?);
        Ok(())
    }

    fn draw(
        &mut self,
        force: bool,
        timeline: Option<(Layout, TimelineFrame)>,
    ) -> Result<bool, Box<dyn std::error::Error>> {
        let fresh = self.render.frame_pending();
        if !fresh && !force {
            return Ok(false);
        }
        let target = self.target.as_mut().ok_or("swapchain target unavailable")?;
        unsafe {
            self.immediate.ClearState();
            self.render.draw(target.texture.as_raw())?;
        }
        target.paint.draw(&self.overlay, timeline)?;
        let status = unsafe { self.swapchain.Present(1, DXGI_PRESENT(0)) };
        status.ok()?;
        self.render.swap();
        if status != windows::Win32::Foundation::DXGI_STATUS_OCCLUDED {
            return Ok(fresh);
        }
        Ok(false)
    }
}

fn create_device() -> windows::core::Result<(ID3D11Device, ID3D11DeviceContext)> {
    let (mut device, mut immediate) = (None, None);
    unsafe {
        D3D11CreateDevice(
            None,
            D3D_DRIVER_TYPE_HARDWARE,
            HMODULE::default(),
            D3D11_CREATE_DEVICE_BGRA_SUPPORT,
            None,
            D3D11_SDK_VERSION,
            Some(&mut device),
            None,
            Some(&mut immediate),
        )?;
    }
    device
        .zip(immediate)
        .ok_or_else(windows::core::Error::empty)
}

struct Overlay {
    factory: ID2D1Factory,
    font: IDWriteTextFormat,
    clock_font: IDWriteTextFormat,
    focus_stroke: ID2D1StrokeStyle,
}

impl Overlay {
    fn new() -> windows::core::Result<Self> {
        unsafe {
            let factory: ID2D1Factory = D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, None)?;
            let write: IDWriteFactory = DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED)?;
            let font = write.CreateTextFormat(
                w!("Segoe UI"),
                None,
                DWRITE_FONT_WEIGHT_NORMAL,
                DWRITE_FONT_STYLE_NORMAL,
                DWRITE_FONT_STRETCH_NORMAL,
                14.0,
                w!("ru-RU"),
            )?;
            let clock_font = write.CreateTextFormat(
                w!("Consolas"),
                None,
                DWRITE_FONT_WEIGHT_NORMAL,
                DWRITE_FONT_STYLE_NORMAL,
                DWRITE_FONT_STRETCH_NORMAL,
                12.0,
                w!("ru-RU"),
            )?;
            clock_font.SetTextAlignment(DWRITE_TEXT_ALIGNMENT_TRAILING)?;
            clock_font.SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER)?;
            clock_font.SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP)?;
            let focus_stroke = factory.CreateStrokeStyle(
                &D2D1_STROKE_STYLE_PROPERTIES {
                    dashStyle: D2D1_DASH_STYLE_DOT,
                    miterLimit: 10.0,
                    ..Default::default()
                },
                None,
            )?;
            Ok(Self {
                factory,
                font,
                clock_font,
                focus_stroke,
            })
        }
    }
}

struct Target {
    texture: ID3D11Texture2D,
    paint: Paint,
}

impl Target {
    fn new(
        swapchain: &IDXGISwapChain1,
        overlay: &Overlay,
        dpi: u32,
    ) -> windows::core::Result<Self> {
        let texture: ID3D11Texture2D = unsafe { swapchain.GetBuffer(0)? };
        let paint = Paint::new(overlay, &texture, dpi)?;
        Ok(Self { texture, paint })
    }
}

struct Paint {
    target: ID2D1RenderTarget,
    background: ID2D1SolidColorBrush,
    foreground: ID2D1SolidColorBrush,
    field: ID2D1SolidColorBrush,
    shadow: ID2D1SolidColorBrush,
    progress: ID2D1SolidColorBrush,
    text: Vec<u16>,
    clock_value: Option<(u64, u64, bool)>,
    clock_text: Vec<u16>,
}

impl Paint {
    fn new(overlay: &Overlay, texture: &ID3D11Texture2D, dpi: u32) -> windows::core::Result<Self> {
        let surface: IDXGISurface = texture.cast()?;
        let dpi = dpi as f32;
        let props = D2D1_RENDER_TARGET_PROPERTIES {
            r#type: D2D1_RENDER_TARGET_TYPE_HARDWARE,
            pixelFormat: D2D1_PIXEL_FORMAT {
                format: DXGI_FORMAT_R8G8B8A8_UNORM,
                alphaMode: D2D1_ALPHA_MODE_IGNORE,
            },
            dpiX: dpi,
            dpiY: dpi,
            ..Default::default()
        };
        unsafe {
            let target = overlay
                .factory
                .CreateDxgiSurfaceRenderTarget(&surface, &props)?;
            let brush = |r: u8, g: u8, b: u8| {
                target.CreateSolidColorBrush(
                    &D2D1_COLOR_F {
                        r: f32::from(r) / 255.0,
                        g: f32::from(g) / 255.0,
                        b: f32::from(b) / 255.0,
                        a: 1.0,
                    },
                    None,
                )
            };
            let background = brush(192, 192, 192)?;
            let foreground = brush(0, 0, 0)?;
            let field = brush(255, 255, 255)?;
            let shadow = brush(128, 128, 128)?;
            let progress = brush(0, 0, 128)?;
            let text = "Пуск/пауза   ← →  Перемотка   B  Аудио   V  Субтитры   F11  Полный экран"
                .encode_utf16()
                .collect();
            Ok(Self {
                target,
                background,
                foreground,
                field,
                shadow,
                progress,
                text,
                clock_value: None,
                clock_text: Vec::new(),
            })
        }
    }

    fn draw(
        &mut self,
        overlay: &Overlay,
        timeline: Option<(Layout, TimelineFrame)>,
    ) -> windows::core::Result<()> {
        unsafe {
            let size = self.target.GetSize();
            let top = (size.height - HINT_HEIGHT).max(0.0);
            let strip = D2D_RECT_F {
                left: 0.0,
                right: size.width,
                top,
                bottom: size.height,
            };
            let label = D2D_RECT_F {
                left: 9.0,
                top: top + 5.0,
                ..strip
            };
            self.target.BeginDraw();
            if let Some((layout, frame)) = timeline {
                self.draw_timeline(overlay, layout, frame);
                self.draw_transport(overlay, layout, frame);
            } else {
                self.target.FillRectangle(&strip, &self.background);
                self.target.DrawText(
                    &self.text,
                    &overlay.font,
                    &label,
                    &self.foreground,
                    D2D1_DRAW_TEXT_OPTIONS_CLIP,
                    DWRITE_MEASURING_MODE_NATURAL,
                );
            }
            self.target.EndDraw(None, None)
        }
    }

    fn draw_timeline(&mut self, overlay: &Overlay, layout: Layout, frame: TimelineFrame) {
        let clock = (frame.elapsed, frame.total, frame.remaining);
        if self.clock_value != Some(clock) {
            self.clock_value = Some(clock);
            self.clock_text.clear();
            let label = if clock.2 {
                format!("-{}", clock_text(clock.0))
            } else {
                format!("{} / {}", clock_text(clock.0), clock_text(clock.1))
            };
            self.clock_text.extend(label.encode_utf16());
        }
        let track = layout.track;
        unsafe {
            self.target.FillRectangle(&layout.row, &self.background);
            self.target.DrawText(
                &self.clock_text,
                &overlay.clock_font,
                &rect(
                    layout.clock.left + 4.0,
                    layout.clock.top,
                    layout.clock.right - 4.0,
                    layout.clock.bottom,
                ),
                &self.foreground,
                D2D1_DRAW_TEXT_OPTIONS_CLIP,
                DWRITE_MEASURING_MODE_NATURAL,
            );
            if frame.focus == Some(Control::Clock) {
                self.focus(overlay, layout.clock, 1.5);
            }
            self.target.FillRectangle(&track, &self.field);
            self.target.FillRectangle(
                &rect(track.left, track.top, track.right - 1.0, track.top + 1.0),
                &self.shadow,
            );
            self.target.FillRectangle(
                &rect(track.left, track.top, track.left + 1.0, track.bottom - 1.0),
                &self.shadow,
            );
            if frame.enabled {
                let x = (track.left + frame.progress).clamp(track.left + 1.0, track.right - 1.0);
                self.target.FillRectangle(
                    &rect(track.left + 1.0, track.top + 1.0, x, track.bottom - 1.0),
                    &self.progress,
                );
                let left = (x - 4.0).clamp(track.left + 1.0, track.right - 9.0);
                let thumb = rect(left, track.top + 1.0, left + 8.0, track.bottom - 1.0);
                self.target.FillRectangle(&thumb, &self.shadow);
                self.target.FillRectangle(
                    &rect(thumb.left, thumb.top, thumb.right - 1.0, thumb.bottom - 1.0),
                    &self.field,
                );
                self.target.FillRectangle(
                    &rect(
                        thumb.left + 1.0,
                        thumb.top + 1.0,
                        thumb.right - 1.0,
                        thumb.bottom - 1.0,
                    ),
                    &self.background,
                );
            }
            if frame.focus == Some(Control::Timeline) {
                self.target.DrawRectangle(
                    &rect(
                        track.left - 1.5,
                        track.top - 1.5,
                        track.right + 1.5,
                        track.bottom + 1.5,
                    ),
                    &self.foreground,
                    1.0,
                    &overlay.focus_stroke,
                );
            }
        }
    }

    fn draw_transport(&self, overlay: &Overlay, layout: Layout, frame: TimelineFrame) {
        let top = layout.transport.top;
        unsafe {
            self.target
                .FillRectangle(&layout.transport, &self.background);
            self.target
                .FillRectangle(&rect(62.0, top + 4.0, 64.0, top + 28.0), &self.shadow);
            for control in BUTTONS {
                let bounds = control.button_bounds(top);
                let pressed = frame.pressed == Some(control);
                let (light, dark) = if pressed {
                    (&self.shadow, &self.field)
                } else {
                    (&self.field, &self.shadow)
                };
                self.target.FillRectangle(&bounds, dark);
                self.target.FillRectangle(
                    &rect(
                        bounds.left,
                        bounds.top,
                        bounds.right - 1.0,
                        bounds.bottom - 1.0,
                    ),
                    light,
                );
                self.target.FillRectangle(
                    &rect(
                        bounds.left + 1.0,
                        bounds.top + 1.0,
                        bounds.right - 1.0,
                        bounds.bottom - 1.0,
                    ),
                    &self.background,
                );
                self.draw_icon(
                    control,
                    bounds.left + if pressed { 1.0 } else { 0.0 },
                    bounds.top + if pressed { 1.0 } else { 0.0 },
                    frame.availability.enabled(control),
                );
                if frame.focus == Some(control) {
                    self.focus(overlay, bounds, 2.5);
                }
            }
        }
    }

    fn focus(&self, overlay: &Overlay, bounds: D2D_RECT_F, inset: f32) {
        unsafe {
            self.target.DrawRectangle(
                &rect(
                    bounds.left + inset,
                    bounds.top + inset,
                    bounds.right - inset,
                    bounds.bottom - inset,
                ),
                &self.foreground,
                1.0,
                &overlay.focus_stroke,
            );
        }
    }

    fn draw_icon(&self, control: Control, left: f32, top: f32, enabled: bool) {
        let brush = if enabled {
            &self.foreground
        } else {
            &self.shadow
        };
        let paths: &[&[(f32, f32)]] = match control {
            Control::Play => &[&[(8.0, 6.0), (17.0, 12.0), (8.0, 18.0), (8.0, 6.0)]],
            Control::Pause => &[
                &[
                    (7.0, 6.0),
                    (10.0, 6.0),
                    (10.0, 18.0),
                    (7.0, 18.0),
                    (7.0, 6.0),
                ],
                &[
                    (14.0, 6.0),
                    (17.0, 6.0),
                    (17.0, 18.0),
                    (14.0, 18.0),
                    (14.0, 6.0),
                ],
            ],
            Control::Back => &[
                &[(11.0, 7.0), (6.0, 12.0), (11.0, 17.0)],
                &[(17.0, 7.0), (12.0, 12.0), (17.0, 17.0)],
            ],
            Control::Forward => &[
                &[(7.0, 7.0), (12.0, 12.0), (7.0, 17.0)],
                &[(13.0, 7.0), (18.0, 12.0), (13.0, 17.0)],
            ],
            Control::Clock | Control::Timeline => return,
        };
        for path in paths {
            for segment in path.windows(2) {
                let (x0, y0) = segment[0];
                let (x1, y1) = segment[1];
                unsafe {
                    self.target.DrawLine(
                        Vector2::new(left + x0, top + y0),
                        Vector2::new(left + x1, top + y1),
                        brush,
                        1.4,
                        None,
                    );
                }
            }
        }
    }
}

fn clock_text(seconds: u64) -> String {
    let minutes = seconds / 60;
    if minutes >= 60 {
        format!("{}:{:02}:{:02}", minutes / 60, minutes % 60, seconds % 60)
    } else {
        format!("{minutes:02}:{:02}", seconds % 60)
    }
}
