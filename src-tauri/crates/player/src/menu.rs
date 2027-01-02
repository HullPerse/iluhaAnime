use crate::engine::Command;
use crate::state::{PlaybackPhase, PlaybackState};
use windows::Win32::Foundation::{HWND, POINT};
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::{PCWSTR, w};

const PLAY_PAUSE: usize = 1;
const FRAME_BACK: usize = 2;
const FRAME_FORWARD: usize = 3;
const FULLSCREEN: usize = 4;
const FIRST_SPEED: usize = 10;
const SPEEDS: [(f64, PCWSTR); 6] = [
    (0.5, w!("0.5x")),
    (0.75, w!("0.75x")),
    (1.0, w!("1x")),
    (1.25, w!("1.25x")),
    (1.5, w!("1.5x")),
    (2.0, w!("2x")),
];

#[cfg_attr(
    feature = "ui-host",
    allow(
        clippy::large_enum_variant,
        reason = "The probe extends the internal playback snapshot"
    )
)]
pub enum MenuAction {
    TogglePlayback,
    Command(Command),
    Fullscreen,
}

struct Popup(HMENU);

impl Popup {
    fn new() -> windows::core::Result<Self> {
        unsafe { CreatePopupMenu().map(Self) }
    }

    fn item(&self, id: usize, title: PCWSTR, flags: MENU_ITEM_FLAGS) -> windows::core::Result<()> {
        unsafe { AppendMenuW(self.0, MF_STRING | flags, id, title) }
    }

    fn submenu(
        &self,
        menu: Self,
        title: PCWSTR,
        flags: MENU_ITEM_FLAGS,
    ) -> windows::core::Result<()> {
        unsafe {
            AppendMenuW(self.0, MF_POPUP | flags, menu.0.0 as usize, title)?;
        }
        std::mem::forget(menu);
        Ok(())
    }
}

impl Drop for Popup {
    fn drop(&mut self) {
        unsafe {
            let _ = DestroyMenu(self.0);
        }
    }
}

pub fn show(
    window: HWND,
    at: POINT,
    playback: &PlaybackState,
    fullscreen: bool,
) -> windows::core::Result<Option<MenuAction>> {
    let enabled = if playback.phase == PlaybackPhase::Ready {
        MF_ENABLED
    } else {
        MF_GRAYED
    };
    let root = Popup::new()?;
    let transport = Popup::new()?;
    let play_pause = if playback.paused == Some(true) {
        w!("Воспроизвести\tSpace")
    } else {
        w!("Пауза\tSpace")
    };
    transport.item(PLAY_PAUSE, play_pause, enabled)?;
    transport.item(FRAME_BACK, w!("Предыдущий кадр\t,"), enabled)?;
    transport.item(FRAME_FORWARD, w!("Следующий кадр\t."), enabled)?;
    root.submenu(transport, w!("Воспроизведение"), enabled)?;

    let speed = Popup::new()?;
    for (index, (rate, label)) in SPEEDS.into_iter().enumerate() {
        let flags = if Some(rate) == playback.speed {
            MF_CHECKED
        } else {
            MF_ENABLED
        };
        speed.item(FIRST_SPEED + index, label, flags)?;
    }
    root.submenu(speed, w!("Скорость"), enabled)?;
    unsafe {
        AppendMenuW(root.0, MF_SEPARATOR, 0, PCWSTR::null())?;
    }
    root.item(
        FULLSCREEN,
        w!("Полный экран\tF"),
        if fullscreen { MF_CHECKED } else { MF_ENABLED },
    )?;

    let selection = unsafe {
        TrackPopupMenu(
            root.0,
            TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON,
            at.x,
            at.y,
            None,
            window,
            None,
        )
    }
    .0 as usize;
    Ok(match selection {
        PLAY_PAUSE => Some(MenuAction::TogglePlayback),
        FRAME_BACK => Some(MenuAction::Command(Command::FrameStep(false))),
        FRAME_FORWARD => Some(MenuAction::Command(Command::FrameStep(true))),
        FULLSCREEN => Some(MenuAction::Fullscreen),
        id if (FIRST_SPEED..FIRST_SPEED + SPEEDS.len()).contains(&id) => Some(MenuAction::Command(
            Command::Speed(SPEEDS[id - FIRST_SPEED].0),
        )),
        _ => None,
    })
}
