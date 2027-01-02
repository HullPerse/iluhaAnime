use crate::LocalPlayback;
use crate::controls::{Availability, Control};
use crate::engine::{Command, Engine, Seek, Worker};
use crate::menu::{self, MenuAction};
use crate::render::{DONE, Geometry, READY, RenderFault, Renderer};
use crate::state::{PlaybackPhase, PlaybackState};
use crate::timeline::{Layout, SeekTarget, TimelineUi, duration};
use std::error::Error;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    ClientToScreen, GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow,
    ScreenToClient,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::HiDpi::{
    DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, GetDpiForWindow, SetProcessDpiAwarenessContext,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetCapture, GetFocus, GetKeyState, ReleaseCapture, SetCapture, VK_SHIFT,
};
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::w;

const RESIZE: u32 = WM_APP + 2;
const PLAYBACK_FAILED: u32 = WM_APP + 6;
const PLAYBACK_STATE: u32 = WM_APP + 7;
const PLAYBACK_STOPPED: u32 = WM_APP + 8;
const INPUT_CANCELLED: u32 = WM_APP + 10;
const OPEN_MENU: u32 = WM_APP + 11;
const STOP_TIMER: usize = 1;
const MAX_DEVICE_RECOVERIES: usize = 2;
#[cfg(feature = "recovery-probe")]
const INJECT_DEVICE_LOSS: u32 = WM_APP + 9;

#[derive(Default)]
struct StateMailbox {
    latest: PlaybackState,
    pending: bool,
}

#[derive(Default)]
struct WindowState {
    playback: PlaybackState,
    fullscreen: Option<WINDOWPLACEMENT>,
}

struct Drag {
    layout: Layout,
    scale: f32,
    duration: f64,
    last_preview: Option<(Instant, f64)>,
}

impl Drag {
    fn time_at(&self, x: i16) -> f64 {
        self.layout
            .time_at(f32::from(x) * self.scale, self.duration)
    }

    fn preview(&mut self, now: Instant, position: f64) -> bool {
        if self.last_preview.is_some_and(|(previous, seconds)| {
            now.duration_since(previous) < Duration::from_millis(80)
                || (position - seconds).abs() < 0.5_f64.min(self.duration / 30.0)
        }) {
            return false;
        }
        self.last_preview = Some((now, position));
        true
    }
}

#[derive(Default)]
struct Controls {
    timeline: TimelineUi,
    drag: Option<Drag>,
    button: Option<(Control, Option<usize>)>,
    video_pressed: bool,
}

impl Controls {
    fn commit(&mut self, worker: &Worker, seconds: f64, now: Instant) -> Result<(), String> {
        worker.seek(Seek::Exact(seconds))?;
        self.timeline.target = Some(SeekTarget {
            seconds,
            requested_at: now,
        });
        Ok(())
    }

    fn cancel_press(&mut self, window: HWND, worker: &Worker) {
        self.video_pressed = false;
        self.timeline.drag_position = None;
        self.timeline.pressed = None;
        let drag = self.drag.take().is_some();
        let pointer_button = self.button.take().is_some_and(|(_, key)| key.is_none());
        if drag {
            worker.cancel_preview();
        }
        if (drag || pointer_button) && unsafe { GetCapture() } == window {
            unsafe {
                let _ = ReleaseCapture();
            }
        }
    }

    fn activate(
        &mut self,
        worker: &Worker,
        playback: &PlaybackState,
        control: Control,
    ) -> Result<(), String> {
        if !Availability::new(playback).enabled(control) {
            return Ok(());
        }
        match control {
            Control::Clock => self.timeline.remaining = !self.timeline.remaining,
            Control::Play => worker.send(Command::SetPaused(false))?,
            Control::Pause => worker.send(Command::SetPaused(true))?,
            Control::Back | Control::Forward => {
                if let Some(duration) = duration(playback) {
                    let now = Instant::now();
                    let position = self.timeline.position(playback, duration, now);
                    let step = if control == Control::Back { -5.0 } else { 5.0 };
                    let seconds = (position + step).clamp(0.0, duration);
                    worker.seek(Seek::Configured(seconds))?;
                    self.timeline.target = Some(SeekTarget {
                        seconds,
                        requested_at: now,
                    });
                }
            }
            Control::Timeline => {}
        }
        Ok(())
    }

    fn reconcile_focus(&mut self, availability: Availability) {
        let Some(focus) = self.timeline.focus else {
            return;
        };
        if availability.enabled(focus) {
            return;
        }
        let neighbor = match focus {
            Control::Play => Some(Control::Pause),
            Control::Pause => Some(Control::Play),
            Control::Back => Some(Control::Forward),
            Control::Forward => Some(Control::Back),
            _ => None,
        };
        self.timeline.focus = neighbor.filter(|control| availability.enabled(*control));
    }

    fn hit(&self, window: HWND, message: LPARAM) -> Option<Control> {
        let size = geometry(window).ok().flatten()?;
        let layout = Layout::new(size).filter(|_| !self.timeline.fullscreen)?;
        let scale = 96.0 / size.dpi as f32;
        layout.control_at(
            f32::from(mouse_x(message)) * scale,
            mouse_y(message) * scale,
        )
    }

    fn mouse_down(
        &mut self,
        window: HWND,
        worker: &Worker,
        message: LPARAM,
        playback: &PlaybackState,
    ) -> windows::core::Result<()> {
        self.cancel_press(window, worker);
        let Some(size) = geometry(window)? else {
            return Ok(());
        };
        let scale = 96.0 / size.dpi as f32;
        let x = mouse_x(message);
        let y = mouse_y(message) * scale;
        if let Some(layout) = Layout::new(size).filter(|_| !self.timeline.fullscreen) {
            if let Some(control) = layout.control_at(f32::from(x) * scale, y)
                && Availability::new(playback).enabled(control)
            {
                unsafe {
                    SetCapture(window);
                }
                if unsafe { GetCapture() } == window {
                    self.timeline.focus = Some(control);
                    if control == Control::Timeline {
                        if let Some(duration) = duration(playback) {
                            let drag = Drag {
                                layout,
                                scale,
                                duration,
                                last_preview: None,
                            };
                            self.timeline.target = None;
                            self.timeline.drag_position = Some(drag.time_at(x));
                            self.drag = Some(drag);
                        }
                    } else {
                        self.button = Some((control, None));
                        self.timeline.pressed = Some(control);
                    }
                }
                return Ok(());
            }
            if y >= layout.row.top {
                return Ok(());
            }
        }
        self.timeline.focus = None;
        self.video_pressed = true;
        Ok(())
    }

    fn mouse_move(&mut self, window: HWND, worker: &Worker, message: LPARAM) -> Result<(), String> {
        if let Some(drag) = &mut self.drag {
            let seconds = drag.time_at(mouse_x(message));
            self.timeline.drag_position = Some(seconds);
            if drag.preview(Instant::now(), seconds) {
                worker.seek(Seek::Preview(seconds))?;
            }
        } else if let Some((control, None)) = self.button {
            self.timeline.pressed = self.hit(window, message).filter(|hit| *hit == control);
        }
        Ok(())
    }

    fn mouse_up(
        &mut self,
        window: HWND,
        worker: &Worker,
        playback: &PlaybackState,
        message: LPARAM,
    ) -> Result<(), String> {
        if let Some(drag) = &self.drag {
            let captured = unsafe { GetCapture() } == window;
            let target = drag.time_at(mouse_x(message));
            self.cancel_press(window, worker);
            if captured {
                return self.commit(worker, target, Instant::now());
            }
        } else if let Some((control, None)) = self.button {
            let clicked =
                unsafe { GetCapture() } == window && self.hit(window, message) == Some(control);
            self.cancel_press(window, worker);
            if clicked {
                return self.activate(worker, playback, control);
            }
        } else if std::mem::take(&mut self.video_pressed) {
            return toggle_playback(worker, playback);
        }
        Ok(())
    }

    fn control_key_down(
        &mut self,
        window: HWND,
        worker: &Worker,
        playback: &PlaybackState,
        key: usize,
    ) -> Option<Result<(), String>> {
        if self.timeline.fullscreen {
            return None;
        }
        if key == 0x09 {
            if !geometry(window)
                .ok()
                .flatten()
                .is_some_and(|size| Layout::new(size).is_some())
            {
                return None;
            }
            self.cancel_press(window, worker);
            let reverse = unsafe { GetKeyState(VK_SHIFT.0.into()) } < 0;
            self.timeline.focus =
                Availability::new(playback).next_focus(self.timeline.focus, reverse);
            return Some(Ok(()));
        }
        let focus = self.timeline.focus?;
        if key == 0x1b {
            self.cancel_press(window, worker);
            self.timeline.focus = None;
            return Some(Ok(()));
        }
        if focus != Control::Timeline {
            if matches!(key, 0x0d | 0x20) {
                if self.button.is_none() && Availability::new(playback).enabled(focus) {
                    self.button = Some((focus, Some(key)));
                    self.timeline.pressed = Some(focus);
                }
                return Some(Ok(()));
            }
            return None;
        }
        let duration = duration(playback)?;
        let now = Instant::now();
        let position = self.timeline.position(playback, duration, now);
        let target = match key {
            0x25 | 0x28 => position - 5.0,
            0x26 | 0x27 => position + 5.0,
            0x21 => position + 60.0,
            0x22 => position - 60.0,
            0x24 => 0.0,
            0x23 => duration,
            _ => return None,
        };
        self.cancel_press(window, worker);
        Some(self.commit(worker, target.clamp(0.0, duration), now))
    }

    fn key_up(
        &mut self,
        worker: &Worker,
        playback: &PlaybackState,
        key: usize,
    ) -> Result<(), String> {
        if let Some((control, Some(pressed))) = self.button
            && pressed == key
        {
            self.button = None;
            self.timeline.pressed = None;
            return self.activate(worker, playback, control);
        }
        Ok(())
    }
}

fn toggle_playback(worker: &Worker, playback: &PlaybackState) -> Result<(), String> {
    worker.send(if playback.eof && playback.paused == Some(true) {
        Command::SetPaused(false)
    } else {
        Command::Pause
    })
}

fn mouse_x(message: LPARAM) -> i16 {
    message.0 as i16
}

fn mouse_y(message: LPARAM) -> f32 {
    f32::from((message.0 >> 16) as i16)
}

enum SessionEnd {
    Closed,
    Recover(PlaybackState),
}

pub fn run(
    dll: &Path,
    media: &str,
    mut options: LocalPlayback<'_>,
    mut observer: impl FnMut(PlaybackState),
) -> Result<(), Box<dyn Error>> {
    let mut state = WindowState::default();
    observe(&mut observer, state.playback.clone())?;
    let window = Window::new()?;
    let mut recoveries = 0;
    let outcome = loop {
        match run_session(dll, media, window.0, &options, &mut state, &mut observer) {
            Ok(SessionEnd::Closed) => break Ok(()),
            Ok(SessionEnd::Recover(checkpoint)) if recoveries < MAX_DEVICE_RECOVERIES => {
                recoveries += 1;
                if checkpoint.phase == PlaybackPhase::Ready {
                    options.release = options.release.map(|_| Default::default());
                    options.resume = Some(checkpoint.clone());
                }
                state.playback = PlaybackState {
                    phase: PlaybackPhase::Recovering,
                    seeking: false,
                    ..checkpoint
                };
                if let Err(error) = observe(&mut observer, state.playback.clone()) {
                    break Err(error.into());
                }
            }
            Ok(SessionEnd::Recover(_)) => break Err("GPU recovery limit reached".into()),
            Err(error) => break Err(error),
        }
    };
    state.playback.phase = if outcome.is_ok() {
        PlaybackPhase::Closed
    } else {
        PlaybackPhase::Failed
    };
    state.playback.seeking = false;
    let observer_result = observe(&mut observer, state.playback);
    outcome?;
    observer_result?;
    println!("clean_shutdown=1");
    Ok(())
}

fn run_session(
    dll: &Path,
    media: &str,
    window: HWND,
    options: &LocalPlayback<'_>,
    state: &mut WindowState,
    observer: &mut impl FnMut(PlaybackState),
) -> Result<SessionEnd, Box<dyn Error>> {
    let resume = options.resume.as_ref();
    let mut settings = options.settings;
    if let Some(previous) = resume {
        settings.volume = previous.volume.unwrap_or(settings.volume).clamp(0.0, 100.0);
        settings.muted = previous.muted.unwrap_or(settings.muted);
    }
    let engine = Engine::new(dll, settings, options.sidecars, options.release.clone())?;
    let (errors, playback_errors) = std::sync::mpsc::sync_channel(1);
    let handle = window.0 as isize;
    let pending = Arc::new(Mutex::new(StateMailbox {
        latest: resume.cloned().unwrap_or_default(),
        pending: false,
    }));
    let publisher = Arc::clone(&pending);
    let worker = engine.start(
        Instant::now(),
        move |error| {
            if errors.try_send(error).is_ok() {
                unsafe {
                    let _ = PostMessageW(
                        Some(HWND(handle as *mut _)),
                        PLAYBACK_FAILED,
                        WPARAM(0),
                        LPARAM(0),
                    );
                }
            }
        },
        move |state| {
            let first = {
                let mut mailbox = publisher
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                mailbox.latest = state;
                !std::mem::replace(&mut mailbox.pending, true)
            };
            if first {
                unsafe {
                    if PostMessageW(
                        Some(HWND(handle as *mut _)),
                        PLAYBACK_STATE,
                        WPARAM(0),
                        LPARAM(0),
                    )
                    .is_err()
                    {
                        publisher
                            .lock()
                            .unwrap_or_else(std::sync::PoisonError::into_inner)
                            .pending = false;
                    }
                }
            }
        },
        move || unsafe {
            let _ = PostMessageW(
                Some(HWND(handle as *mut _)),
                PLAYBACK_STOPPED,
                WPARAM(0),
                LPARAM(0),
            );
        },
    )?;
    let checkpoint = Arc::clone(&pending);
    let mut renderer = Renderer::start(window, engine.clone(), geometry(window)?, move || {
        checkpoint
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .latest
            .clone()
    })?;
    let mut controls = Controls::default();
    controls.timeline.fullscreen = state.fullscreen.is_some();
    renderer.timeline(controls.timeline);
    let mut opening = Some(media.to_owned());
    let mut closing = false;
    let mut failure = None;
    let shown = unsafe { IsWindowVisible(window).as_bool() };
    let mut message = MSG::default();

    loop {
        match unsafe { GetMessageW(&mut message, None, 0, 0) }.0 {
            -1 => return Err(windows::core::Error::from_thread().into()),
            0 => break,
            _ => {}
        }
        if message.hwnd != window {
            dispatch(&message);
            continue;
        }
        let timeline_before = controls.timeline;
        let result = match message.message {
            DONE => break,
            PLAYBACK_STOPPED => {
                unsafe {
                    let _ = KillTimer(Some(window), STOP_TIMER);
                }
                renderer.stop();
                Ok(())
            }
            WM_TIMER if message.wParam.0 == STOP_TIMER => {
                eprintln!("Playback stop timed out");
                renderer.stop();
                Ok(())
            }
            PLAYBACK_STATE if !closing => {
                let snapshot = {
                    let mut mailbox = pending
                        .lock()
                        .unwrap_or_else(std::sync::PoisonError::into_inner);
                    mailbox.pending = false;
                    mailbox.latest.clone()
                };
                if resume.is_some() && snapshot.phase == PlaybackPhase::Opening {
                    Ok(())
                } else {
                    if duration(&snapshot).is_none() {
                        if controls.drag.is_some() || snapshot.phase != PlaybackPhase::Ready {
                            controls.cancel_press(window, &worker);
                        }
                        controls.timeline.target = None;
                    } else if controls
                        .timeline
                        .target
                        .is_some_and(|target| !target.pending(&snapshot, Instant::now()))
                    {
                        controls.timeline.target = None;
                    }
                    let previous = &state.playback;
                    let availability = Availability::new(&snapshot);
                    controls.reconcile_focus(availability);
                    if availability != Availability::new(previous)
                        || snapshot.phase != previous.phase
                        || snapshot.paused != previous.paused
                        || snapshot.seeking != previous.seeking
                        || snapshot.duration_seconds != previous.duration_seconds
                        || (snapshot.paused == Some(true) && snapshot.position != previous.position)
                    {
                        renderer.wake();
                    }
                    state.playback = snapshot.clone();
                    observe(observer, snapshot)
                }
            }
            #[cfg(feature = "recovery-probe")]
            INJECT_DEVICE_LOSS if !closing && state.playback.phase == PlaybackPhase::Ready => {
                renderer.inject_loss();
                Ok(())
            }
            PLAYBACK_FAILED => Err(playback_errors
                .try_recv()
                .unwrap_or_else(|_| "Playback failed".to_owned())),
            READY if !closing => {
                if let Some(media) = opening.take() {
                    if !shown {
                        unsafe {
                            let _ = ShowWindow(window, SW_SHOW);
                        }
                    }
                    worker.send(Command::Open {
                        file: media,
                        resume: resume.cloned(),
                    })
                } else {
                    Ok(())
                }
            }
            WM_CLOSE | CLOSE_REQUEST if !closing => {
                closing = true;
                controls.cancel_press(window, &worker);
                stop_after_playback(window, &worker, &renderer, opening.is_none());
                Ok(())
            }
            WM_CLOSE | CLOSE_REQUEST => Ok(()),
            RESIZE if !closing => geometry(window)
                .map(|size| {
                    controls.cancel_press(window, &worker);
                    if size.and_then(Layout::new).is_none() {
                        controls.timeline.focus = None;
                    }
                    renderer.resize(size);
                })
                .map_err(|error| error.to_string()),
            INPUT_CANCELLED if !closing => {
                let focus_lost =
                    message.wParam.0 == WM_KILLFOCUS as usize && unsafe { GetFocus() } != window;
                let captured = controls.drag.is_some()
                    || controls.button.is_some_and(|(_, key)| key.is_none());
                if focus_lost || (captured && unsafe { GetCapture() } != window) {
                    controls.cancel_press(window, &worker);
                }
                Ok(())
            }
            OPEN_MENU if !closing && options.context_menu => {
                controls.cancel_press(window, &worker);
                renderer.timeline(controls.timeline);
                match menu_position(window, message.lParam, controls.timeline.fullscreen)
                    .and_then(|at| {
                        menu::show(window, at, &state.playback, controls.timeline.fullscreen)
                            .transpose()
                    })
                    .transpose()
                {
                    Ok(Some(MenuAction::TogglePlayback)) => {
                        toggle_playback(&worker, &state.playback)
                    }
                    Ok(Some(MenuAction::Command(command))) => worker.send(command),
                    Ok(Some(MenuAction::Fullscreen)) => {
                        change_fullscreen(window, state, &mut controls, &worker)
                    }
                    Ok(None) => Ok(()),
                    Err(error) => {
                        eprintln!("Не удалось открыть меню плеера: {error}");
                        Ok(())
                    }
                }
            }
            WM_KEYDOWN if !closing => {
                if let Some(result) =
                    controls.control_key_down(window, &worker, &state.playback, message.wParam.0)
                {
                    result
                } else {
                    match message.wParam.0 {
                        #[cfg(feature = "performance-probe")]
                        0x77 if state.playback.phase == PlaybackPhase::Ready => {
                            worker.send(Command::ReportMetrics)
                        }
                        #[cfg(feature = "performance-probe")]
                        0x76 if state.playback.phase == PlaybackPhase::Ready => {
                            worker.send(Command::SelectTrack(crate::state::TrackKind::Sub, Some(2)))
                        }
                        0x20 if state.playback.phase == PlaybackPhase::Ready => {
                            toggle_playback(&worker, &state.playback)
                        }
                        key @ (0x25 | 0x27) if state.playback.phase == PlaybackPhase::Ready => {
                            controls.timeline.target = None;
                            worker.seek(Seek::Relative(if key == 0x25 { -5 } else { 5 }))
                        }
                        0x26 if state.playback.phase == PlaybackPhase::Ready => {
                            worker.send(Command::VolumeUp)
                        }
                        0x28 if state.playback.phase == PlaybackPhase::Ready => {
                            worker.send(Command::VolumeDown)
                        }
                        0x4d if state.playback.phase == PlaybackPhase::Ready => {
                            worker.send(Command::ToggleMute)
                        }
                        0x42 if state.playback.phase == PlaybackPhase::Ready => {
                            worker.send(Command::Audio)
                        }
                        0x56 if state.playback.phase == PlaybackPhase::Ready => {
                            worker.send(Command::Subtitles)
                        }
                        key @ (0xbc | 0xbe) if state.playback.phase == PlaybackPhase::Ready => {
                            worker.send(Command::FrameStep(key == 0xbe))
                        }
                        key if key == 0x5d
                            || (key == 0x79 && unsafe { GetKeyState(VK_SHIFT.0.into()) } < 0) =>
                        {
                            unsafe {
                                let _ =
                                    PostMessageW(Some(window), OPEN_MENU, WPARAM(0), LPARAM(-1));
                            }
                            Ok(())
                        }
                        key if matches!(key, 0x46 | 0x7a)
                            || (key == 0x1b && state.fullscreen.is_some()) =>
                        {
                            change_fullscreen(window, state, &mut controls, &worker)
                        }
                        0x1b => {
                            closing = true;
                            stop_after_playback(window, &worker, &renderer, opening.is_none());
                            Ok(())
                        }
                        _ => Ok(()),
                    }
                }
            }
            WM_KEYUP if !closing => controls.key_up(&worker, &state.playback, message.wParam.0),
            WM_LBUTTONDOWN if !closing && state.playback.phase == PlaybackPhase::Ready => controls
                .mouse_down(window, &worker, message.lParam, &state.playback)
                .map_err(|error| error.to_string()),
            WM_MOUSEMOVE if !closing && (controls.drag.is_some() || controls.button.is_some()) => {
                controls.mouse_move(window, &worker, message.lParam)
            }
            WM_LBUTTONUP if !closing => {
                controls.mouse_up(window, &worker, &state.playback, message.lParam)
            }
            _ => {
                dispatch(&message);
                Ok(())
            }
        };
        if controls.timeline != timeline_before {
            renderer.timeline(controls.timeline);
        }
        if let Err(error) = result {
            failure.get_or_insert(error);
            closing = true;
            renderer.stop();
        }
    }

    unsafe {
        let _ = KillTimer(Some(window), STOP_TIMER);
    }
    controls.cancel_press(window, &worker);
    renderer.stop();
    let render_result = renderer.finish();
    drop(worker);
    drop(engine);
    discard_session_messages(window);
    if let Some(error) = failure {
        return Err(error.into());
    }
    match render_result {
        Ok(()) => Ok(SessionEnd::Closed),
        Err(RenderFault::DeviceLost { .. }) if closing => Ok(SessionEnd::Closed),
        Err(RenderFault::DeviceLost { code, checkpoint }) => {
            eprintln!("GPU device lost: {code:?}");
            Ok(SessionEnd::Recover(
                if checkpoint.phase == PlaybackPhase::Ready {
                    *checkpoint
                } else {
                    state.playback.clone()
                },
            ))
        }
        Err(RenderFault::Other(error)) => Err(error.into()),
    }
}

fn discard_session_messages(window: HWND) {
    let mut message = MSG::default();
    for (first, last) in [
        (READY, DONE),
        (PLAYBACK_FAILED, PLAYBACK_STOPPED),
        (INPUT_CANCELLED, INPUT_CANCELLED),
        (OPEN_MENU, OPEN_MENU),
        (WM_TIMER, WM_TIMER),
    ] {
        unsafe {
            while PeekMessageW(&mut message, Some(window), first, last, PM_REMOVE).as_bool() {}
        }
    }
}
fn observe(observer: &mut impl FnMut(PlaybackState), state: PlaybackState) -> Result<(), String> {
    catch_unwind(AssertUnwindSafe(|| observer(state)))
        .map_err(|_| "Playback observer panicked".to_owned())
}

fn stop_after_playback(window: HWND, worker: &Worker, renderer: &Renderer, opened: bool) {
    if !opened {
        renderer.stop();
        return;
    }
    let timer = unsafe { SetTimer(Some(window), STOP_TIMER, 1500, None) };
    if timer == 0 || worker.send(Command::Stop).is_err() {
        renderer.stop();
    }
}

fn geometry(window: HWND) -> windows::core::Result<Option<Geometry>> {
    unsafe {
        if IsIconic(window).as_bool() {
            return Ok(None);
        }
        let mut client = RECT::default();
        GetClientRect(window, &mut client)?;
        Ok((client.right > 0 && client.bottom > 0).then(|| Geometry {
            width: client.right as u32,
            height: client.bottom as u32,
            dpi: GetDpiForWindow(window).max(1),
        }))
    }
}

fn dispatch(message: &MSG) {
    unsafe {
        let _ = TranslateMessage(message);
        DispatchMessageW(message);
    }
}

struct Window(HWND);

impl Window {
    fn new() -> windows::core::Result<Self> {
        unsafe {
            // An embedding process may have established process DPI awareness already.
            let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            let instance = GetModuleHandleW(None)?;
            let name = w!("IluhaNativePlayer");
            let class = WNDCLASSW {
                hInstance: instance.into(),
                lpszClassName: name,
                lpfnWndProc: Some(window_proc),
                hCursor: LoadCursorW(None, IDC_ARROW)?,
                ..Default::default()
            };
            if RegisterClassW(&class) == 0
                && windows::core::Error::from_thread().code()
                    != windows::Win32::Foundation::ERROR_CLASS_ALREADY_EXISTS.to_hresult()
            {
                return Err(windows::core::Error::from_thread());
            }
            CreateWindowExW(
                WINDOW_EX_STYLE(0),
                name,
                w!("ИлюхаАниме"),
                WS_OVERLAPPEDWINDOW,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                1280,
                720,
                None,
                None,
                Some(instance.into()),
                None,
            )
            .map(Self)
        }
    }
}

impl Drop for Window {
    fn drop(&mut self) {
        unsafe {
            let _ = DestroyWindow(self.0);
        }
    }
}

unsafe extern "system" fn window_proc(
    window: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    unsafe {
        match message {
            WM_CONTEXTMENU => {
                let _ = PostMessageW(Some(window), OPEN_MENU, WPARAM(0), lparam);
                LRESULT(0)
            }
            WM_KILLFOCUS | WM_CAPTURECHANGED => {
                let _ = PostMessageW(
                    Some(window),
                    INPUT_CANCELLED,
                    WPARAM(message as usize),
                    LPARAM(0),
                );
                DefWindowProcW(window, message, wparam, lparam)
            }
            WM_SIZE | WM_EXITSIZEMOVE | WM_CLOSE => {
                let routed = if message != WM_CLOSE {
                    RESIZE
                } else {
                    CLOSE_REQUEST
                };
                let _ = PostMessageW(Some(window), routed, WPARAM(0), LPARAM(0));
                LRESULT(0)
            }
            WM_DPICHANGED => {
                let bounds = &*(lparam.0 as *const RECT);
                let _ = SetWindowPos(
                    window,
                    None,
                    bounds.left,
                    bounds.top,
                    bounds.right - bounds.left,
                    bounds.bottom - bounds.top,
                    SWP_NOZORDER | SWP_NOACTIVATE,
                );
                let _ = PostMessageW(Some(window), RESIZE, WPARAM(0), LPARAM(0));
                LRESULT(0)
            }
            _ => DefWindowProcW(window, message, wparam, lparam),
        }
    }
}

const CLOSE_REQUEST: u32 = WM_APP + 5;

fn change_fullscreen(
    window: HWND,
    state: &mut WindowState,
    controls: &mut Controls,
    worker: &Worker,
) -> Result<(), String> {
    controls.cancel_press(window, worker);
    controls.timeline.focus = None;
    toggle_fullscreen(window, &mut state.fullscreen)
        .map(|()| controls.timeline.fullscreen = state.fullscreen.is_some())
        .map_err(|error| error.to_string())
}

fn menu_position(window: HWND, coords: LPARAM, fullscreen: bool) -> Option<POINT> {
    let size = geometry(window).ok().flatten()?;
    if coords.0 as i32 == -1 {
        let mut center = POINT {
            x: (size.width / 2) as i32,
            y: (size.height / 2) as i32,
        };
        return unsafe { ClientToScreen(window, &mut center) }
            .as_bool()
            .then_some(center);
    }
    let at = POINT {
        x: i32::from(mouse_x(coords)),
        y: mouse_y(coords) as i32,
    };
    let mut client = at;
    if !unsafe { ScreenToClient(window, &mut client) }.as_bool()
        || client.x < 0
        || client.y < 0
        || client.x >= size.width as i32
        || client.y >= size.height as i32
    {
        return None;
    }
    if !fullscreen
        && Layout::new(size)
            .is_some_and(|layout| client.y as f32 * 96.0 / size.dpi as f32 >= layout.row.top)
    {
        return None;
    }
    Some(at)
}

fn toggle_fullscreen(
    window: HWND,
    placement: &mut Option<WINDOWPLACEMENT>,
) -> windows::core::Result<()> {
    unsafe {
        if let Some(saved) = placement.take() {
            SetWindowLongPtrW(window, GWL_STYLE, WS_OVERLAPPEDWINDOW.0 as isize);
            SetWindowPlacement(window, &saved)?;
            SetWindowPos(
                window,
                None,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED,
            )?;

            return Ok(());
        }
        let mut saved = WINDOWPLACEMENT {
            length: size_of::<WINDOWPLACEMENT>() as u32,
            ..Default::default()
        };
        GetWindowPlacement(window, &mut saved)?;
        let monitor = MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST);
        let mut info = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !GetMonitorInfoW(monitor, &mut info).as_bool() {
            return Err(windows::core::Error::from_thread());
        }
        let bounds = info.rcMonitor;
        SetWindowLongPtrW(
            window,
            GWL_STYLE,
            WS_POPUP.0 as isize | WS_VISIBLE.0 as isize,
        );
        SetWindowPos(
            window,
            None,
            bounds.left,
            bounds.top,
            bounds.right - bounds.left,
            bounds.bottom - bounds.top,
            SWP_NOZORDER | SWP_FRAMECHANGED,
        )?;
        *placement = Some(saved);

        Ok(())
    }
}
