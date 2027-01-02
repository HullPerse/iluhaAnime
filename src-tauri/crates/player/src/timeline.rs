use crate::controls::{Availability, BUTTONS, Control, ROW_HEIGHT as TRANSPORT_HEIGHT, contains};
use crate::render::Geometry;
use crate::state::{PlaybackPhase, PlaybackState};
use std::time::{Duration, Instant};
use windows::Win32::Graphics::Direct2D::Common::D2D_RECT_F;

pub const HINT_HEIGHT: f32 = 30.0;
const ROW_HEIGHT: f32 = 26.0;
const SEEK_TOLERANCE: f64 = 0.3;
const SEEK_TIMEOUT: Duration = Duration::from_secs(2);
const MAX_EXTRAPOLATION: Duration = Duration::from_millis(250);

#[derive(Clone, Copy)]
pub struct Layout {
    pub row: D2D_RECT_F,
    pub clock: D2D_RECT_F,
    pub track: D2D_RECT_F,
    pub transport: D2D_RECT_F,
}

impl Layout {
    pub fn new(size: Geometry) -> Option<Self> {
        let scale = 96.0 / size.dpi as f32;
        let width = size.width as f32 * scale;
        let height = size.height as f32 * scale;
        let top = height - TRANSPORT_HEIGHT - ROW_HEIGHT;
        let left = 4.0;
        let clock_right = 132.0;
        let track_left = clock_right + 4.0;
        let track_right = width - 4.0;
        if top < 0.0 || track_right - track_left < 16.0 {
            return None;
        }
        Some(Self {
            row: rect(0.0, top, width, top + ROW_HEIGHT),
            clock: rect(left, top + 2.0, clock_right, top + ROW_HEIGHT - 2.0),
            track: rect(track_left, top + 5.0, track_right, top + ROW_HEIGHT - 5.0),
            transport: rect(0.0, top + ROW_HEIGHT, width, height),
        })
    }

    pub fn control_at(self, x: f32, y: f32) -> Option<Control> {
        if contains(self.track, x, y) {
            return Some(Control::Timeline);
        }
        if contains(self.clock, x, y) {
            return Some(Control::Clock);
        }
        BUTTONS
            .into_iter()
            .find(|control| contains(control.button_bounds(self.transport.top), x, y))
    }

    pub fn time_at(self, x: f32, duration: f64) -> f64 {
        let fraction = (x - self.track.left) / (self.track.right - self.track.left);
        f64::from(fraction.clamp(0.0, 1.0)) * duration
    }
}

pub fn rect(left: f32, top: f32, right: f32, bottom: f32) -> D2D_RECT_F {
    D2D_RECT_F {
        left,
        top,
        right,
        bottom,
    }
}

pub fn duration(state: &PlaybackState) -> Option<f64> {
    state.duration_seconds.filter(|seconds| {
        state.phase == PlaybackPhase::Ready && seconds.is_finite() && *seconds > 0.0
    })
}

#[derive(Clone, Copy, PartialEq)]
pub struct SeekTarget {
    pub seconds: f64,
    pub requested_at: Instant,
}

impl SeekTarget {
    pub fn pending(self, state: &PlaybackState, now: Instant) -> bool {
        now.saturating_duration_since(self.requested_at) < SEEK_TIMEOUT
            && (state.seeking
                || !state.position.is_some_and(|sample| {
                    sample.observed_at >= self.requested_at
                        && (sample.seconds - self.seconds).abs() <= SEEK_TOLERANCE
                }))
    }
}

#[derive(Clone, Copy, Default, PartialEq)]
pub struct TimelineUi {
    pub fullscreen: bool,
    pub focus: Option<Control>,
    pub pressed: Option<Control>,
    pub remaining: bool,
    pub drag_position: Option<f64>,
    pub target: Option<SeekTarget>,
}

#[derive(Clone, Copy, PartialEq)]
pub struct TimelineFrame {
    pub elapsed: u64,
    pub total: u64,
    pub progress: f32,
    pub focus: Option<Control>,
    pub pressed: Option<Control>,
    pub remaining: bool,
    pub availability: Availability,
    pub enabled: bool,
}

impl TimelineUi {
    pub fn position(self, state: &PlaybackState, duration: f64, now: Instant) -> f64 {
        let position = self
            .drag_position
            .or_else(|| {
                self.target
                    .filter(|target| target.pending(state, now))
                    .map(|target| target.seconds)
            })
            .unwrap_or_else(|| {
                state.position.map_or(0.0, |sample| {
                    if state.paused != Some(false) || state.seeking {
                        return sample.seconds;
                    }
                    let elapsed = now
                        .saturating_duration_since(sample.observed_at)
                        .min(MAX_EXTRAPOLATION);
                    sample.seconds + elapsed.as_secs_f64() * state.speed.unwrap_or(1.0)
                })
            });
        position.clamp(0.0, duration)
    }

    pub fn frame(self, state: &PlaybackState, layout: Layout, now: Instant) -> TimelineFrame {
        let duration = duration(state);
        let total = duration.unwrap_or_default();
        let position = self.position(state, total, now);
        let width = layout.track.right - layout.track.left;
        let availability = Availability::new(state);
        TimelineFrame {
            elapsed: if self.remaining {
                (total - position) as u64
            } else {
                position as u64
            },
            total: total as u64,
            progress: if total > 0.0 {
                (position as f32 / total as f32 * width).round().min(width)
            } else {
                0.0
            },
            focus: self.focus.filter(|control| availability.enabled(*control)),
            pressed: self
                .pressed
                .filter(|control| availability.enabled(*control)),
            remaining: self.remaining && duration.is_some(),
            availability,
            enabled: duration.is_some(),
        }
    }
}
