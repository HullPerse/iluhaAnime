use crate::state::{PlaybackPhase, PlaybackState};
use crate::timeline::{duration, rect};
use windows::Win32::Graphics::Direct2D::Common::D2D_RECT_F;

pub const ROW_HEIGHT: f32 = 32.0;
pub const BUTTONS: [Control; 4] = [
    Control::Play,
    Control::Pause,
    Control::Back,
    Control::Forward,
];
pub const TAB_ORDER: [Control; 6] = [
    Control::Clock,
    Control::Timeline,
    Control::Play,
    Control::Pause,
    Control::Back,
    Control::Forward,
];

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Control {
    Clock,
    Timeline,
    Play,
    Pause,
    Back,
    Forward,
}

impl Control {
    pub fn button_bounds(self, top: f32) -> D2D_RECT_F {
        let left = match self {
            Self::Play => 4.0,
            Self::Pause => 32.0,
            Self::Back => 68.0,
            Self::Forward => 96.0,
            Self::Clock | Self::Timeline => {
                unreachable!("only the transport row uses button bounds")
            }
        };
        rect(left, top + 4.0, left + 24.0, top + 28.0)
    }
}

pub fn contains(bounds: D2D_RECT_F, x: f32, y: f32) -> bool {
    x >= bounds.left && x < bounds.right && y >= bounds.top && y < bounds.bottom
}

#[derive(Clone, Copy, PartialEq)]
pub struct Availability {
    ready: bool,
    timeline: bool,
    paused: Option<bool>,
    back: bool,
    forward: bool,
}

impl Availability {
    pub fn new(state: &PlaybackState) -> Self {
        let ready = state.phase == PlaybackPhase::Ready;
        let length = duration(state);
        Self {
            ready,
            timeline: length.is_some(),
            paused: state.paused,
            back: length.is_some()
                && state
                    .position
                    .is_some_and(|position| position.seconds > 0.0),
            forward: !state.eof
                && length
                    .zip(state.position)
                    .is_some_and(|(length, position)| position.seconds < length),
        }
    }

    pub fn enabled(self, control: Control) -> bool {
        self.ready
            && match control {
                Control::Clock => true,
                Control::Timeline => self.timeline,
                Control::Play => self.paused == Some(true),
                Control::Pause => self.paused == Some(false),
                Control::Back => self.back,
                Control::Forward => self.forward,
            }
    }

    pub fn next_focus(self, current: Option<Control>, reverse: bool) -> Option<Control> {
        let current =
            current.and_then(|control| TAB_ORDER.iter().position(|item| *item == control));
        if reverse {
            TAB_ORDER[..current.unwrap_or(TAB_ORDER.len())]
                .iter()
                .rev()
                .copied()
                .find(|control| self.enabled(*control))
        } else {
            let first = current.map_or(0, |index| index + 1);
            TAB_ORDER[first..]
                .iter()
                .copied()
                .find(|control| self.enabled(*control))
        }
    }
}
