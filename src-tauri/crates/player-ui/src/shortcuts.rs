use super::{Action, Panel, Player, SPEEDS, SkipSource, ViewMode};
use gpui::{Context, KeyDownEvent, Window};
use iluha_native_player::{PlaybackPhase, PlaybackState, ui_host::Command};
use serde::Deserialize;
use std::{path::PathBuf, time::Instant};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetKeyboardLayout, HKL, MAPVK_VK_TO_CHAR, MAPVK_VSC_TO_VK_EX, MapVirtualKeyExW, ToUnicodeEx,
    VK_SHIFT,
};

#[derive(Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
enum ShortcutAction {
    PlayPause,
    SeekBackward,
    SeekForward,
    PrevChapter,
    NextChapter,
    VolumeUp,
    VolumeDown,
    ToggleMute,
    FrameBackward,
    FrameForward,
    SubtitleOffsetDown,
    SubtitleOffsetUp,
    SubtitleOffsetDownFine,
    SubtitleOffsetUpFine,
    AudioOffsetDown,
    AudioOffsetUp,
    AudioOffsetDownFine,
    AudioOffsetUpFine,
    ResetDelays,
    ToggleDiagnostics,
    ToggleAutoHide,
    JumpToTime,
    PlaylistDown,
    PlaylistUp,
    PlaylistActivate,
    NextFile,
    PrevFile,
    ToggleFullscreen,
    ToggleAlwaysOnTop,
    ViewMinimal,
    ViewCompact,
    ViewNormal,
    ToggleCheatsheet,
    ExitCinemaMode,
    TogglePlaylist,
    SkipChapter,
    SpeedDown,
    SpeedUp,
    SpeedReset,
    CycleSubtitle,
    CycleAudio,
    SeekToStart,
    SeekToEnd,
    SeekPercent0,
    SeekPercent1,
    SeekPercent2,
    SeekPercent3,
    SeekPercent4,
    SeekPercent5,
    SeekPercent6,
    SeekPercent7,
    SeekPercent8,
    SeekPercent9,
    #[serde(other)]
    Unsupported,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Shortcut {
    id: ShortcutAction,
    code: String,
    #[serde(skip)]
    key: Option<(String, bool)>,
    ctrl: bool,
    alt: bool,
    shift: bool,
    meta: bool,
    hold: bool,
    pub(super) label: String,
    pub(super) display: String,
}

pub(super) fn validate(bindings: Vec<Shortcut>) -> Vec<Shortcut> {
    bindings
        .into_iter()
        .take(64)
        .filter_map(|mut binding| {
            if binding.id == ShortcutAction::Unsupported {
                return None;
            }
            if binding.code.len() > 24
                || matches!(
                    binding.code.as_str(),
                    "Tab" | "Escape" | "F11" | "ContextMenu"
                )
            {
                return None;
            }
            binding.label = binding
                .label
                .chars()
                .filter(|ch| !ch.is_control())
                .take(96)
                .collect();
            binding.display = binding
                .display
                .chars()
                .filter(|ch| !ch.is_control())
                .take(40)
                .collect();
            Some(binding)
        })
        .collect()
}

// GPUI folds Shift into the translated character for digits and OEM keys.
// Convert DOM physical codes using the layout of the player window thread.
fn resolve_key(code: &str, shift: bool, layout: HKL) -> Option<(String, bool)> {
    let named = match code {
        "ArrowLeft" => Some("left"),
        "ArrowRight" => Some("right"),
        "ArrowUp" => Some("up"),
        "ArrowDown" => Some("down"),
        "Space" => Some("space"),
        "Enter" | "NumpadEnter" => Some("enter"),
        "NumpadAdd" => Some("+"),
        "NumpadSubtract" => Some("-"),
        "NumpadMultiply" => Some("*"),
        "NumpadDivide" => Some("/"),
        "NumpadDecimal" => Some("."),
        "Home" => Some("home"),
        "End" => Some("end"),
        "PageUp" => Some("pageup"),
        "PageDown" => Some("pagedown"),
        "Backspace" => Some("backspace"),
        "Insert" => Some("insert"),
        "Delete" => Some("delete"),
        _ => None,
    };
    if let Some(key) = named {
        return Some((key.into(), shift));
    }
    if code
        .strip_prefix('F')
        .and_then(|n| n.parse::<u8>().ok())
        .is_some_and(|n| (1..=24).contains(&n))
    {
        return Some((code.to_ascii_lowercase(), shift));
    }
    let letter = code.strip_prefix("Key").filter(|letter| letter.len() == 1);
    let digit = code.strip_prefix("Digit").filter(|digit| digit.len() == 1);
    let (scan, fold_shift) = if let Some(letter) = letter {
        const ROWS: [(&str, u32); 3] =
            [("QWERTYUIOP", 0x10), ("ASDFGHJKL", 0x1e), ("ZXCVBNM", 0x2c)];
        (
            ROWS.iter()
                .find_map(|(row, start)| row.find(letter).map(|offset| start + offset as u32))?,
            false,
        )
    } else if let Some(digit) = digit {
        ("1234567890".find(digit)? as u32 + 2, true)
    } else {
        let scan = match code {
            "Minus" => 0x0c,
            "Equal" => 0x0d,
            "BracketLeft" => 0x1a,
            "BracketRight" => 0x1b,
            "Semicolon" => 0x27,
            "Quote" => 0x28,
            "Backquote" => 0x29,
            "Backslash" => 0x2b,
            "Comma" => 0x33,
            "Period" => 0x34,
            "Slash" => 0x35,
            "IntlBackslash" => 0x56,
            _ => return None,
        };
        (scan, true)
    };
    // These Win32 calls only translate an existing scan code. Flag 0x4
    // prevents ToUnicodeEx from changing the thread's dead-key state.
    let vk = unsafe { MapVirtualKeyExW(scan, MAPVK_VSC_TO_VK_EX, Some(layout)) };
    if shift && fold_shift {
        let mut keys = [0; 256];
        keys[usize::from(VK_SHIFT.0)] = 0x80;
        let mut buffer = [0; 8];
        let count = unsafe { ToUnicodeEx(vk, scan, &keys, &mut buffer, 0x5, Some(layout)) };
        let units = buffer.get(..count.unsigned_abs() as usize)?;
        return (!units.is_empty()).then(|| (String::from_utf16_lossy(units), false));
    }
    let key = unsafe { MapVirtualKeyExW(vk, MAPVK_VK_TO_CHAR, Some(layout)) } & 0xffff;
    char::from_u32(key)
        .filter(|ch| !ch.is_control())
        .map(|ch| (ch.to_ascii_lowercase().to_string(), shift))
}

fn code_matches(event: &KeyDownEvent, code: &str) -> bool {
    let layout = unsafe { GetKeyboardLayout(0) };
    resolve_key(code, false, layout).is_some_and(|(key, _)| key == event.keystroke.key)
}

#[derive(Clone, PartialEq, Eq)]
pub(super) enum PlaylistCursor {
    Local(PathBuf),
    Catalog(usize),
}

impl Player {
    pub(super) fn playlist_cursor_index(&self) -> Option<usize> {
        match self.playlist_cursor.as_ref()? {
            PlaylistCursor::Local(path) => self.queue.files.iter().position(|file| file == path),
            PlaylistCursor::Catalog(index) => self
                .catalog_episodes()
                .filter(|episodes| *index < episodes.labels.len())
                .map(|_| *index),
        }
    }

    pub(super) fn playlist_position(&self) -> Option<usize> {
        self.playlist_cursor_index().or_else(|| {
            self.catalog_episodes()
                .map(|episodes| episodes.selected)
                .or(self.queue.index)
        })
    }

    fn move_playlist_cursor(&mut self, down: bool, cx: &mut Context<Self>) {
        if !self.playlist {
            return;
        }
        let count = self
            .catalog_episodes()
            .map_or(self.queue.files.len(), |episodes| episodes.labels.len());
        let Some(last) = count.checked_sub(1) else {
            return;
        };
        let current = self.playlist_position().unwrap_or(0);
        let index = if down {
            (current + 1).min(last)
        } else {
            current.saturating_sub(1)
        };
        self.playlist_cursor = Some(if self.catalog_episodes().is_some() {
            PlaylistCursor::Catalog(index)
        } else {
            PlaylistCursor::Local(self.queue.files[index].clone())
        });
        self.playlist_scroll
            .scroll_to_item(index, gpui::ScrollStrategy::Nearest);
        cx.notify();
    }

    fn refresh_shortcut_layout(&mut self) {
        let layout = unsafe { GetKeyboardLayout(0) };
        if self.shortcut_layout == Some(layout) {
            return;
        }
        self.shortcut_layout = Some(layout);
        if let Some(bindings) = &mut self.shortcuts {
            for binding in bindings {
                binding.key = resolve_key(&binding.code, binding.shift, layout);
            }
        }
    }

    pub(super) fn configured_shortcut(
        &mut self,
        event: &KeyDownEvent,
        state: &PlaybackState,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> bool {
        use ShortcutAction::*;
        let key = &event.keystroke.key;
        let modifiers = event.keystroke.modifiers;
        if matches!(
            key.as_str(),
            "tab" | "f11" | "menu" | "contextmenu" | "apps" | "enter"
        ) && !(key == "enter" && state.phase == PlaybackPhase::Ready)
        {
            return false;
        }
        #[cfg(feature = "performance-probe")]
        if key == "f8" || key == "f7" {
            return false;
        }
        let widget = self.timeline_focus.is_focused(window) || self.volume_focus.is_focused(window);
        if widget
            && !modifiers.control
            && !modifiers.alt
            && !modifiers.platform
            && matches!(
                key.as_str(),
                "left" | "right" | "up" | "down" | "home" | "end" | "pageup" | "pagedown"
            )
        {
            return false;
        }
        self.refresh_shortcut_layout();
        let Some(binding) =
            self.shortcuts.as_ref().and_then(|keys| {
                keys.iter().find(|binding| {
                    binding.key.as_ref().is_some_and(|(resolved, shift)| {
                        resolved == key && *shift == modifiers.shift
                    }) && binding.ctrl == modifiers.control
                        && binding.alt == modifiers.alt
                        && binding.meta == modifiers.platform
                })
            })
        else {
            return key != "enter";
        };
        if event.is_held && !binding.hold {
            return true;
        }
        let action = binding.id;
        if matches!(action, PlaylistDown | PlaylistUp | PlaylistActivate) && !self.playlist {
            return key != "enter";
        }
        match action {
            ToggleFullscreen => self.activate(Action::Fullscreen, window, cx),
            ToggleCheatsheet => self.activate(Action::Panel(Panel::Shortcuts), window, cx),
            ToggleDiagnostics => self.activate(Action::Panel(Panel::StreamStatistics), window, cx),
            ToggleAlwaysOnTop => self.activate(Action::Topmost, window, cx),
            ToggleAutoHide => self.set_auto_hide(!self.auto_hide, window, cx),
            JumpToTime if !state.live && state.seek_window().is_some() => {
                self.activate(Action::Panel(Panel::JumpToTime), window, cx);
            }
            ExitCinemaMode if self.cinema => self.activate(Action::Cinema, window, cx),
            _ if self.switching || state.phase != PlaybackPhase::Ready => {}
            PlayPause if key != "space" || widget || self.root_focus.is_focused(window) => {
                self.activate(Action::Playback, window, cx)
            }
            VolumeUp | VolumeDown => self.change_volume(action == VolumeUp),
            ToggleMute => self.send(Command::ToggleMute),
            FrameBackward | FrameForward => {
                self.activate(Action::Frame(action == FrameForward), window, cx)
            }
            CycleAudio => {
                self.send(Command::Audio);
                self.show_info(window, cx);
            }
            CycleSubtitle => {
                self.cancel_subtitle_request();
                self.send(Command::Subtitles);
                self.show_info(window, cx);
            }
            ViewMinimal => self.activate(Action::View(ViewMode::Minimal), window, cx),
            ViewCompact => self.activate(Action::View(ViewMode::Compact), window, cx),
            ViewNormal => self.activate(Action::View(ViewMode::Normal), window, cx),
            TogglePlaylist => self.activate(Action::Playlist, window, cx),
            PlaylistDown | PlaylistUp => self.move_playlist_cursor(action == PlaylistDown, cx),
            PlaylistActivate => {
                if let Some(index) = self.playlist_position() {
                    self.activate(Action::Episode(index), window, cx);
                }
            }
            NextFile | PrevFile => {
                if let Some(target) = self.neighbor(action == NextFile) {
                    self.activate(Action::Episode(target), window, cx);
                }
            }
            SkipChapter if !state.live => {
                if let Some(range) = state.seek_window() {
                    let clock = self.position(state, range.end, Instant::now());
                    let chapters = state
                        .media_info
                        .as_ref()
                        .map_or(&[][..], |info| info.chapters.as_slice());
                    if let Some((source, end, next)) =
                        self.skip_target(chapters, self.chapter_position(clock), range.end)
                    {
                        let seek = match source {
                            SkipSource::Chapter(_) => Action::SeekChapter(end),
                            SkipSource::Provider(..) | SkipSource::Detected(..) => {
                                Action::Seek(end)
                            }
                        };
                        let action = self
                            .neighbor(true)
                            .filter(|_| next)
                            .map_or(seek, Action::Episode);
                        self.activate(action, window, cx);
                    }
                }
            }
            SpeedDown | SpeedUp | SpeedReset if !state.live => {
                let speed = state.speed.unwrap_or(1.0);
                let index = SPEEDS
                    .iter()
                    .enumerate()
                    .min_by(|(_, a), (_, b)| (*a - speed).abs().total_cmp(&(*b - speed).abs()))
                    .map_or(2, |(index, _)| index);
                let next = match action {
                    SpeedDown => SPEEDS[index.saturating_sub(1)],
                    SpeedUp => SPEEDS[(index + 1).min(SPEEDS.len() - 1)],
                    _ => 1.0,
                };
                self.activate(Action::SelectSpeed(next), window, cx);
            }
            ResetDelays => {
                self.send(Command::TrackDelay {
                    subtitle: true,
                    seconds: 0.0,
                });
                self.send(Command::TrackDelay {
                    subtitle: false,
                    seconds: 0.0,
                });
                self.show_info(window, cx);
            }
            SubtitleOffsetDown
            | SubtitleOffsetUp
            | SubtitleOffsetDownFine
            | SubtitleOffsetUpFine => {
                self.send(Command::TrackDelay {
                    subtitle: true,
                    seconds: adjusted_delay(state.subtitle_delay, action),
                });
                self.show_info(window, cx);
            }
            AudioOffsetDown | AudioOffsetUp | AudioOffsetDownFine | AudioOffsetUpFine => {
                self.send(Command::TrackDelay {
                    subtitle: false,
                    seconds: adjusted_delay(state.audio_delay, action),
                });
                self.show_info(window, cx);
            }
            action => {
                if let Some(range) = state.seek_window() {
                    let position = self.position(state, range.end, Instant::now());
                    match action {
                        SeekBackward => self.finish_seek(position - 5.0, cx),
                        SeekForward => self.finish_seek(position + 5.0, cx),
                        SeekToStart => self.finish_seek(range.start, cx),
                        SeekToEnd => self.finish_seek(range.end, cx),
                        PrevChapter | NextChapter if !state.live => {
                            let chapter_position = self.chapter_position(position);
                            let chapters = state
                                .media_info
                                .as_ref()
                                .map_or(&[][..], |info| info.chapters.as_slice());
                            let index = chapters
                                .iter()
                                .rposition(|chapter| chapter.time <= chapter_position + 0.05);
                            let next = action == NextChapter;
                            let marker = if next {
                                chapters.get(index.map_or(0, |index| index + 1))
                            } else {
                                index
                                    .and_then(|index| index.checked_sub(1))
                                    .and_then(|index| chapters.get(index))
                            };
                            if let Some(marker) = marker {
                                self.seek_chapter(marker.time, cx);
                            } else if chapters.is_empty() || self.neighbor(next).is_some() {
                                self.finish_seek(position + if next { 5.0 } else { -5.0 }, cx);
                            }
                        }
                        action
                            if (SeekPercent0 as u8..=SeekPercent9 as u8)
                                .contains(&(action as u8)) =>
                        {
                            let ratio = f64::from(action as u8 - SeekPercent0 as u8) / 10.0;
                            self.finish_seek(range.start + (range.end - range.start) * ratio, cx);
                        }
                        _ => {}
                    }
                }
            }
        }
        window.prevent_default();
        true
    }

    pub(super) fn fallback_shortcut(
        &mut self,
        event: &KeyDownEvent,
        state: &PlaybackState,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> bool {
        use ShortcutAction::*;
        let key = event.keystroke.key.as_str();
        let modifiers = event.keystroke.modifiers;
        if modifiers.alt || modifiers.platform || modifiers.shift {
            return false;
        }
        let action = match (key, modifiers.control) {
            ("f1", false) => SubtitleOffsetDown,
            ("f2", false) => SubtitleOffsetUp,
            ("f3", false) => AudioOffsetDown,
            ("f4", false) => AudioOffsetUp,
            ("f1", true) => SubtitleOffsetDownFine,
            ("f2", true) => SubtitleOffsetUpFine,
            ("f3", true) => AudioOffsetDownFine,
            ("f4", true) => AudioOffsetUpFine,
            ("f5", false) => ResetDelays,
            _ if modifiers.control && code_matches(event, "KeyA") => {
                if !event.is_held {
                    self.activate(super::Action::Topmost, window, cx);
                }
                window.prevent_default();
                return true;
            }
            _ => return false,
        };
        if (event.is_held && action == ResetDelays)
            || self.switching
            || state.phase != PlaybackPhase::Ready
        {
            window.prevent_default();
            return true;
        }
        match action {
            ResetDelays => {
                self.send(Command::TrackDelay {
                    subtitle: true,
                    seconds: 0.0,
                });
                self.send(Command::TrackDelay {
                    subtitle: false,
                    seconds: 0.0,
                });
            }
            _ => {
                let subtitle = matches!(
                    action,
                    SubtitleOffsetDown
                        | SubtitleOffsetUp
                        | SubtitleOffsetDownFine
                        | SubtitleOffsetUpFine
                );
                let current = if subtitle {
                    state.subtitle_delay
                } else {
                    state.audio_delay
                };
                self.send(Command::TrackDelay {
                    subtitle,
                    seconds: adjusted_delay(current, action),
                });
            }
        }
        self.show_info(window, cx);
        window.prevent_default();
        true
    }
}

fn adjusted_delay(current: Option<f64>, action: ShortcutAction) -> f64 {
    use ShortcutAction::*;
    let delta = match action {
        AudioOffsetDown | SubtitleOffsetDown => -0.5,
        AudioOffsetUp | SubtitleOffsetUp => 0.5,
        AudioOffsetDownFine | SubtitleOffsetDownFine => -0.05,
        _ => 0.05,
    };
    (((current.unwrap_or_default() + delta) * 1000.0).round() / 1000.0).clamp(-300.0, 300.0)
}

#[derive(Default)]
pub(super) struct JumpInput {
    value: String,
    cursor: usize,
    select_all: bool,
    pub(super) invalid: bool,
}

impl JumpInput {
    fn insert(&mut self, text: &str) {
        let text = text.trim();
        if text.is_empty()
            || !text
                .bytes()
                .all(|byte| byte.is_ascii_digit() || matches!(byte, b':' | b',' | b'.'))
        {
            return;
        }
        let count = if self.select_all { 0 } else { self.value.len() };
        if text.len() > 24 - count {
            return;
        }
        if self.select_all {
            self.value.clear();
            self.cursor = 0;
            self.select_all = false;
        }
        self.value.insert_str(self.cursor, text);
        self.cursor += text.len();
        self.invalid = false;
    }

    fn remove(&mut self, before: bool) {
        if self.select_all {
            *self = Self::default();
        } else if before && self.cursor > 0 {
            self.cursor -= 1;
            self.value.remove(self.cursor);
            self.invalid = false;
        } else if !before && self.cursor < self.value.len() {
            self.value.remove(self.cursor);
            self.invalid = false;
        }
    }

    pub(super) fn value(&self) -> &str {
        &self.value
    }

    pub(super) fn display(&self) -> String {
        if self.select_all {
            return self.value.clone();
        }
        let (left, right) = self.value.split_at(self.cursor);
        format!("{left}│{right}")
    }

    pub(super) fn selected(&self) -> bool {
        self.select_all && !self.value.is_empty()
    }

    fn seconds(&self) -> Option<f64> {
        let mut parts = self.value.split(':');
        let count = self.value.split(':').count();
        if count > 3 {
            return None;
        }
        let mut seconds = 0.0;
        for index in 0..count {
            let part = parts.next()?;
            let last = index + 1 == count;
            let number = if last {
                let (whole, fraction) = part.split_once(['.', ',']).unwrap_or((part, "0"));
                if whole.is_empty()
                    || fraction.is_empty()
                    || !whole
                        .bytes()
                        .chain(fraction.bytes())
                        .all(|byte| byte.is_ascii_digit())
                {
                    return None;
                }
                part.replace(',', ".").parse::<f64>().ok()?
            } else {
                if part.is_empty() || !part.bytes().all(|byte| byte.is_ascii_digit()) {
                    return None;
                }
                part.parse::<f64>().ok()?
            };
            if (count > 1 && index + 2 >= count && number >= 60.0) || !number.is_finite() {
                return None;
            }
            seconds = seconds * 60.0 + number;
        }
        Some(seconds)
    }
}

impl Player {
    pub(super) fn submit_jump(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(seconds) = self.jump.seconds() {
            self.finish_seek(seconds, cx);
            self.close_panel(window, cx);
        } else {
            self.jump.invalid = true;
            cx.notify();
        }
    }

    pub(super) fn jump_key(
        &mut self,
        event: &KeyDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let key = event.keystroke.key.as_str();
        let modifiers = event.keystroke.modifiers;
        match key {
            "enter" if !event.is_held => self.submit_jump(window, cx),
            _ if modifiers.control && code_matches(event, "KeyA") => self.jump.select_all = true,
            "v" if modifiers.control => {
                if let Some(text) = cx.read_from_clipboard().and_then(|item| item.text()) {
                    self.jump.insert(&text);
                }
            }
            "backspace" | "delete" => self.jump.remove(key == "backspace"),
            "home" | "end" | "left" | "right" => {
                self.jump.cursor = match key {
                    "home" => 0,
                    "end" => self.jump.value.len(),
                    "left" if self.jump.select_all => 0,
                    "right" if self.jump.select_all => self.jump.value.len(),
                    "left" => self.jump.cursor.saturating_sub(1),
                    _ => (self.jump.cursor + 1).min(self.jump.value.len()),
                };
                self.jump.select_all = false;
            }
            _ if !modifiers.control && !modifiers.alt && !modifiers.platform => {
                self.jump
                    .insert(event.keystroke.key_char.as_deref().unwrap_or(key));
            }
            _ => {}
        }
        window.prevent_default();
        cx.stop_propagation();
        cx.notify();
    }
}
