use super::{Player, ViewMode, clock};
use crate::{Media, video::Texture};
use gpui::{
    BackgroundExecutor, Context, DirectXSource, Div, GpuCanvasContext, Pixels, SurfaceSource, Task,
    Window, div, gpu_canvas, prelude::*, px, rgb,
};
use gpui_windows::DirectXRenderer;
use iluha_native_player::{
    SeekWindow,
    preview::{MediaStamp, PreviewConfig, PreviewFrame, PreviewService, quantize_ms},
};
use std::{cell::RefCell, path::PathBuf, rc::Rc, sync::Arc, time::Instant};
use windows::Win32::Graphics::Direct3D11::ID3D11Device;

const IMAGE_WIDTH: f32 = 160.0;
const IMAGE_HEIGHT: f32 = 90.0;

struct Hover {
    x: Pixels,
    seconds: f64,
    bucket: u64,
    last_event: Instant,
    generation: Option<u64>,
    /// First generation of the current continuous hover session. Deliveries
    /// from this session stay displayable while the cursor keeps moving; a
    /// pause, leave or source switch starts a fresh floor.
    floor: Option<u64>,
}

pub(super) struct TimelinePreview {
    config: PreviewConfig,
    executor: BackgroundExecutor,
    service: Option<PreviewService>,
    source: Option<MediaStamp>,
    source_task: Option<Task<()>>,
    hover: Option<Hover>,
    surface: Rc<RefCell<Option<Surface>>>,
}

impl TimelinePreview {
    pub(super) fn new(dll: PathBuf, executor: BackgroundExecutor) -> Self {
        Self {
            config: PreviewConfig::for_dll(dll),
            executor,
            service: None,
            source: None,
            source_task: None,
            hover: None,
            surface: Rc::default(),
        }
    }

    fn request(&mut self) {
        if let (Some(service), Some(source), Some(hover)) =
            (&self.service, &self.source, &mut self.hover)
            && let Ok(generation) = service.request_stamped(source.clone(), hover.seconds)
        {
            hover.generation = Some(generation);
            if hover.floor.is_none() {
                hover.floor = Some(generation);
            }
        }
    }

    fn clear(&mut self) {
        self.source_task.take();
        self.source = None;
        self.hover = None;
        self.surface.borrow_mut().take();
    }

    pub(super) fn cancel(&mut self) -> bool {
        if self.hover.is_none() {
            return false;
        }
        self.clear();
        if let Some(service) = &self.service {
            service.cancel();
        }
        true
    }

    pub(super) fn reset(&mut self, device: bool) {
        self.clear();
        if let Some(service) = &self.service {
            if device {
                service.recover();
            } else {
                service.reset();
            }
        }
        if device {
            self.release_service();
        }
    }

    pub(super) fn close(&mut self) {
        self.reset(false);
        self.release_service();
    }

    fn release_service(&mut self) {
        if let Some(service) = self.service.take() {
            self.executor.spawn(async move { drop(service) }).detach();
        }
    }
}

impl Drop for TimelinePreview {
    fn drop(&mut self) {
        self.close();
    }
}

struct Surface {
    generation: u64,
    device: ID3D11Device,
    texture: Texture,
}

fn paint(
    gpu: &mut GpuCanvasContext<'_, '_>,
    surface: &mut Option<Surface>,
    frame: &Arc<PreviewFrame>,
    generation: u64,
    size: (u32, u32),
) -> Result<bool, String> {
    let Some(device) = gpu.try_device::<DirectXRenderer>() else {
        return Ok(false);
    };
    if surface
        .as_ref()
        .is_some_and(|surface| surface.device != device)
    {
        surface.take();
        return Ok(false);
    }
    let fresh = surface
        .as_ref()
        .is_none_or(|surface| surface.generation != generation);
    if fresh {
        let imported = frame
            .import_texture(&device)
            .map_err(|error| error.to_string())?;
        let immediate =
            unsafe { device.GetImmediateContext() }.map_err(|error| error.to_string())?;
        let texture = match surface.take() {
            Some(surface) if surface.texture.size == size => surface.texture,
            _ => Texture::new(&device, size)?,
        };
        if !imported.try_acquire_consumer() {
            return Ok(false);
        }
        // GPUI samples after the canvas callback. Copy into a GPUI-owned
        // texture while holding the keyed mutex, then submit that local view.
        unsafe { immediate.CopyResource(&texture.buffer, imported.texture()) };
        imported
            .release_consumer()
            .map_err(|error| error.to_string())?;
        *surface = Some(Surface {
            generation,
            device,
            texture,
        });
    }
    if let Some(surface) = surface {
        gpu.paint_surface(SurfaceSource::DirectX(DirectXSource::View(
            surface.texture.view.clone(),
        )));
    }
    Ok(fresh)
}

impl Player {
    pub(super) fn toggle_timeline_images(&mut self, cx: &mut Context<Self>) {
        self.timeline_images = !self.timeline_images;
        self.update_controls(|controls| controls.timeline_images = Some(self.timeline_images));
        if !self.timeline_images {
            self.timeline_preview.get_mut().close();
        }
        cx.notify();
    }

    fn shows_timeline_image(&self) -> bool {
        self.timeline_images && matches!(self.session.restart.0, Media::Local(_))
    }

    fn can_preview(&self) -> bool {
        !self.switching
            && self.view != ViewMode::Minimal
            && self.panel.is_none()
            && self.menu.is_none()
            && self.drag.is_none()
    }

    pub(super) fn timeline_hover(
        &mut self,
        x: Pixels,
        left: f32,
        width: Pixels,
        range: SeekWindow,
        window: &Window,
        cx: &mut Context<Self>,
    ) {
        if !self.can_preview() {
            return;
        }
        let show_image = self.shows_timeline_image() && !self.session.trace.preview_disabled;
        let fraction = ((f64::from(x) - f64::from(left)) / f64::from(width)).clamp(0.0, 1.0);
        let seconds = range.start + fraction * (range.end - range.start);
        let now = Instant::now();
        let preview = self.timeline_preview.get_mut();
        let bucket = quantize_ms(seconds, preview.config.bucket_ms);
        if let Some(hover) = &mut preview.hover
            && hover.bucket == bucket
            && (preview.service.is_some() || !show_image)
        {
            hover.x = x;
            hover.seconds = seconds;
            hover.last_event = now;
            cx.notify();
            return;
        }
        let previous = preview.hover.take();
        let continuous = previous.as_ref().is_some_and(|hover| {
            now.saturating_duration_since(hover.last_event) <= preview.config.burst_window()
        });
        let floor = if continuous {
            previous.as_ref().and_then(|hover| hover.floor)
        } else {
            None
        };
        if std::env::var_os("PREVIEW_TRACE").is_some() {
            println!(
                "preview_hover bucket={bucket} at={:.1}",
                self.session.started.elapsed().as_secs_f64() * 1000.0
            );
        }
        preview.hover = Some(Hover {
            x,
            seconds,
            bucket,
            last_event: now,
            generation: None,
            floor,
        });
        if !show_image {
            cx.notify();
            return;
        }
        let Some(path) = self.queue.active_path().map(PathBuf::from) else {
            cx.notify();
            return;
        };
        if preview.service.is_none() {
            let Some(device) = self.session.video.borrow().display_device() else {
                cx.notify();
                return;
            };
            let wake = self.session.wake.clone();
            match PreviewService::with_display_device(preview.config.clone(), device, move || {
                let _ = wake.try_send(());
            }) {
                Ok(service) => preview.service = Some(service),
                Err(error) => {
                    eprintln!("timeline preview worker: {error}");
                    cx.notify();
                    return;
                }
            }
        }
        if preview.source.is_some() {
            preview.request();
        } else if preview.source_task.is_none() {
            let source = preview
                .executor
                .spawn(async move { MediaStamp::from_path(&path) });
            preview.source_task = Some(cx.spawn_in(window, async move |player, cx| {
                let source = source.await;
                let _ = player.update_in(cx, |player, _, cx| {
                    let preview = player.timeline_preview.get_mut();
                    preview.source_task.take();
                    preview.source = source.ok();
                    preview.request();
                    cx.notify();
                });
            }));
        }
        cx.notify();
    }

    pub(super) fn timeline_preview_overlay(
        &mut self,
        window: &Window,
        hidden: bool,
    ) -> Option<Div> {
        if hidden || !self.can_preview() {
            self.timeline_preview.get_mut().cancel();
            return None;
        }
        let show_image = self.shows_timeline_image();
        let preview = self.timeline_preview.borrow();
        let hover = preview.hover.as_ref()?;
        let trace = self.session.trace.state;
        let bottom = self.bottom(window) + 4.0;
        let width =
            px(if show_image { IMAGE_WIDTH + 4.0 } else { 72.0 }).min(window.viewport_size().width);
        let image_width = f32::from((width - px(2.0)).max(px(0.0))).min(IMAGE_WIDTH);
        let image_height =
            IMAGE_HEIGHT.min((f32::from(window.viewport_size().height) - bottom - 22.0).max(0.0));
        let frame = (|| {
            if !show_image || image_width <= 0.0 || image_height <= 0.0 {
                return None;
            }
            let min_generation = hover.floor.or(hover.generation)?;
            let service = preview.service.as_ref()?;
            let source = preview.source.as_ref()?;
            let Some(delivery) = service.try_latest_since(min_generation) else {
                if std::env::var_os("PREVIEW_TRACE").is_some() {
                    println!(
                        "preview_wait floor={min_generation} latest={:?}",
                        hover.generation
                    );
                }
                return None;
            };
            if !service.validate_display_delivery(&delivery, source, min_generation) {
                if std::env::var_os("PREVIEW_TRACE").is_some() {
                    println!(
                        "preview_reject floor={min_generation} delivery={} latest={:?}",
                        delivery.generation, hover.generation
                    );
                }
                return None;
            }
            let generation = delivery.generation;
            let frame = Arc::clone(delivery.result.as_ref().ok()?);
            let surface = Rc::clone(&preview.surface);
            let size = (frame.width, frame.height);
            let scale =
                (image_width / size.0.max(1) as f32).min(image_height / size.1.max(1) as f32);
            let width = size.0 as f32 * scale;
            let height = size.1 as f32 * scale;
            let requested_at = delivery.requested_at;
            let cache_hit = delivery.cache_hit;
            let frame_bucket = delivery.key.bucket_ms;
            let media_position_delta_ms = hover.bucket.abs_diff(frame_bucket);
            Some(gpu_canvas(move |gpu| {
                match paint(gpu, &mut surface.borrow_mut(), &frame, generation, size) {
                    Ok(true) if trace => println!(
                        "timeline_preview_composited ms={:.3} cache_hit={cache_hit} generation={generation} bucket={frame_bucket} media_position_delta_ms={media_position_delta_ms}",
                        requested_at.elapsed().as_secs_f64() * 1000.0
                    ),
                    Err(error) if trace => eprintln!("timeline preview paint: {error}"),
                    _ => {}
                }
            }).w(px(width)).h(px(height)))
        })();
        let left = (hover.x - width / 2.0)
            .clamp(px(0.0), (window.viewport_size().width - width).max(px(0.0)));
        Some(
            div()
                .absolute()
                .left(left)
                .bottom(px(bottom))
                .w(width)
                .flex()
                .flex_col()
                .items_center()
                .bg(rgb(crate::theme::SURFACE))
                .text_color(rgb(crate::theme::BLACK))
                .border_1()
                .border_color(rgb(crate::theme::SHADOW))
                .when(show_image, |popup| {
                    popup.child(
                        div()
                            .w(px(image_width))
                            .h(px(image_height))
                            .flex()
                            .items_center()
                            .justify_center()
                            .bg(rgb(crate::theme::BLACK))
                            .children(frame),
                    )
                })
                .child(
                    div()
                        .h(px(18.0))
                        .flex()
                        .items_center()
                        .child(clock(hover.seconds as u64)),
                ),
        )
    }
}
