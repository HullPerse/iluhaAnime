//! Windows Runtime transport for [`super::PlayerSmtc`].
//!
//! Binds `SystemMediaTransportControls` to the player window HWND through the
//! existing `windows` crate. Event callbacks only convert and forward typed
//! input through the supplied non-blocking sink; they never poll.

use super::{
    SmtcButton, SmtcCapabilities, SmtcInput, SmtcMetadata, SmtcStatus, SmtcTimeline, SmtcTransport,
};
use std::sync::{Arc, Mutex};
use windows::Foundation::{TimeSpan, TypedEventHandler};
use windows::Media::{
    MediaPlaybackStatus, MediaPlaybackType, PlaybackPositionChangeRequestedEventArgs,
    SystemMediaTransportControls, SystemMediaTransportControlsButton,
    SystemMediaTransportControlsButtonPressedEventArgs,
    SystemMediaTransportControlsTimelineProperties,
};
use windows::Win32::Foundation::HWND;
use windows::Win32::System::WinRT::ISystemMediaTransportControlsInterop;
use windows::core::{HSTRING, factory};

type InputSink = Arc<dyn Fn(SmtcInput) + Send + Sync>;

struct Active {
    controls: SystemMediaTransportControls,
    button_token: i64,
    position_token: i64,
}

impl Drop for Active {
    fn drop(&mut self) {
        let _ = self.controls.SetIsEnabled(false);
        let _ = self.controls.RemoveButtonPressed(self.button_token);
        let _ = self
            .controls
            .RemovePlaybackPositionChangeRequested(self.position_token);
        if let Ok(display) = self.controls.DisplayUpdater() {
            let _ = display.ClearAll();
        }
    }
}

pub struct WindowsSmtc {
    hwnd: Option<isize>,
    on_input: InputSink,
    active: Mutex<Option<Active>>,
}

impl WindowsSmtc {
    /// `hwnd` is the raw Win32 window handle as an integer. Passing `None`
    /// keeps the transport inert.
    pub fn new(hwnd: Option<isize>, on_input: impl Fn(SmtcInput) + Send + Sync + 'static) -> Self {
        Self {
            hwnd,
            on_input: Arc::new(on_input),
            active: Mutex::new(None),
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Option<Active>> {
        self.active
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn attach(&self) -> windows::core::Result<Active> {
        let Some(hwnd) = self.hwnd else {
            return Err(windows::core::Error::from_hresult(
                windows::Win32::Foundation::E_HANDLE,
            ));
        };
        let factory: ISystemMediaTransportControlsInterop =
            factory::<SystemMediaTransportControls, ISystemMediaTransportControlsInterop>()?;
        // The HWND belongs to the player window and stays alive until teardown.
        let controls: SystemMediaTransportControls =
            unsafe { factory.GetForWindow(HWND(hwnd as _))? };

        let sink = Arc::clone(&self.on_input);
        let button_token = controls.ButtonPressed(&TypedEventHandler::<
            SystemMediaTransportControls,
            SystemMediaTransportControlsButtonPressedEventArgs,
        >::new(move |_, args| {
            let button = args
                .as_ref()
                .ok_or_else(|| {
                    windows::core::Error::from_hresult(windows::Win32::Foundation::E_POINTER)
                })?
                .Button()?;
            let button = match button {
                SystemMediaTransportControlsButton::Play => Some(SmtcButton::Play),
                SystemMediaTransportControlsButton::Pause => Some(SmtcButton::Pause),
                SystemMediaTransportControlsButton::Next => Some(SmtcButton::Next),
                SystemMediaTransportControlsButton::Previous => Some(SmtcButton::Previous),
                SystemMediaTransportControlsButton::FastForward => Some(SmtcButton::FastForward),
                SystemMediaTransportControlsButton::Rewind => Some(SmtcButton::Rewind),
                _ => None,
            };
            if let Some(button) = button {
                // Non-blocking: the sink only queues work for the UI thread.
                sink(SmtcInput::Button(button));
            }
            Ok(())
        }))?;

        let sink = Arc::clone(&self.on_input);
        let position_token =
            match controls.PlaybackPositionChangeRequested(&TypedEventHandler::<
                SystemMediaTransportControls,
                PlaybackPositionChangeRequestedEventArgs,
            >::new(move |_, args| {
                let requested = args
                    .as_ref()
                    .ok_or_else(|| {
                        windows::core::Error::from_hresult(windows::Win32::Foundation::E_POINTER)
                    })?
                    .RequestedPlaybackPosition()?;
                let seconds = ticks_to_seconds(requested.Duration);
                sink(SmtcInput::Seek(seconds));
                Ok(())
            })) {
                Ok(token) => token,
                Err(error) => {
                    let _ = controls.RemoveButtonPressed(button_token);
                    return Err(error);
                }
            };

        let session = Active {
            controls,
            button_token,
            position_token,
        };
        let controls = &session.controls;
        controls.SetIsPlayEnabled(false)?;
        controls.SetIsPauseEnabled(false)?;
        controls.SetIsNextEnabled(false)?;
        controls.SetIsPreviousEnabled(false)?;
        controls.SetIsFastForwardEnabled(false)?;
        controls.SetIsRewindEnabled(false)?;
        controls.SetIsStopEnabled(false)?;
        controls.SetIsRecordEnabled(false)?;
        if let Ok(display) = controls.DisplayUpdater() {
            let _ = display.SetType(MediaPlaybackType::Video);
        }
        controls.SetPlaybackStatus(MediaPlaybackStatus::Changing)?;
        controls.SetIsEnabled(true)?;
        Ok(session)
    }
}

impl SmtcTransport for WindowsSmtc {
    fn enable(&self) {
        let mut active = self.lock();
        if active.is_some() {
            return;
        }
        match self.attach() {
            Ok(session) => *active = Some(session),
            Err(error) => eprintln!("player SMTC initialization failed: {error}"),
        }
    }

    fn disable(&self) {
        let session = self.lock().take();
        drop(session);
    }

    fn set_metadata(&self, metadata: &SmtcMetadata) {
        let active = self.lock();
        let Some(session) = active.as_ref() else {
            return;
        };
        let result = (|| -> windows::core::Result<()> {
            let display = session.controls.DisplayUpdater()?;
            display.SetType(MediaPlaybackType::Video)?;
            let video = display.VideoProperties()?;
            video.SetTitle(&HSTRING::from(metadata.title.as_str()))?;
            video.SetSubtitle(&HSTRING::from(metadata.subtitle.as_deref().unwrap_or("")))?;
            display.Update()
        })();
        if let Err(error) = result {
            eprintln!("player SMTC metadata update failed: {error}");
        }
    }

    fn set_status(&self, status: SmtcStatus) {
        let active = self.lock();
        let Some(session) = active.as_ref() else {
            return;
        };
        let status = match status {
            SmtcStatus::Changing => MediaPlaybackStatus::Changing,
            SmtcStatus::Stopped => MediaPlaybackStatus::Stopped,
            SmtcStatus::Playing => MediaPlaybackStatus::Playing,
            SmtcStatus::Paused => MediaPlaybackStatus::Paused,
        };
        let _ = session.controls.SetPlaybackStatus(status);
    }

    fn set_capabilities(&self, capabilities: &SmtcCapabilities) {
        let active = self.lock();
        let Some(session) = active.as_ref() else {
            return;
        };
        let controls = &session.controls;
        let _ = controls.SetIsPlayEnabled(capabilities.play);
        let _ = controls.SetIsPauseEnabled(capabilities.pause);
        let _ = controls.SetIsNextEnabled(capabilities.next);
        let _ = controls.SetIsPreviousEnabled(capabilities.previous);
        let _ = controls.SetIsFastForwardEnabled(capabilities.fast_forward);
        let _ = controls.SetIsRewindEnabled(capabilities.rewind);
    }

    fn set_timeline(&self, timeline: &SmtcTimeline) {
        let active = self.lock();
        let Some(session) = active.as_ref() else {
            return;
        };
        let Ok(properties) = SystemMediaTransportControlsTimelineProperties::new() else {
            return;
        };
        let range = if timeline.end.is_finite() && timeline.end > timeline.start.max(0.0) {
            (
                timeline.start.max(0.0),
                timeline.end.max(0.0),
                timeline.min_seek.max(0.0),
                timeline.max_seek.max(0.0),
                timeline.position.max(0.0),
            )
        } else {
            (0.0, 0.0, 0.0, 0.0, 0.0)
        };
        let _ = properties.SetStartTime(TimeSpan {
            Duration: seconds_to_ticks(range.0),
        });
        let _ = properties.SetEndTime(TimeSpan {
            Duration: seconds_to_ticks(range.1),
        });
        let _ = properties.SetMinSeekTime(TimeSpan {
            Duration: seconds_to_ticks(range.2),
        });
        let _ = properties.SetMaxSeekTime(TimeSpan {
            Duration: seconds_to_ticks(range.3),
        });
        let _ = properties.SetPosition(TimeSpan {
            Duration: seconds_to_ticks(range.4.clamp(0.0, range.1.max(0.0))),
        });
        let _ = session.controls.UpdateTimelineProperties(&properties);
    }
}

impl Drop for WindowsSmtc {
    fn drop(&mut self) {
        self.disable();
    }
}

fn seconds_to_ticks(seconds: f64) -> i64 {
    if !seconds.is_finite() || seconds <= 0.0 {
        return 0;
    }
    (seconds * 10_000_000.0).round().min(i64::MAX as f64) as i64
}

fn ticks_to_seconds(ticks: i64) -> f64 {
    ticks as f64 / 10_000_000.0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn time_span_conversion_round_trips_seconds() {
        assert_eq!(seconds_to_ticks(-1.0), 0);
        assert_eq!(seconds_to_ticks(f64::NAN), 0);
        assert_eq!(seconds_to_ticks(12.5), 125_000_000);
        assert!((ticks_to_seconds(125_000_000) - 12.5).abs() < f64::EPSILON);
    }
}
