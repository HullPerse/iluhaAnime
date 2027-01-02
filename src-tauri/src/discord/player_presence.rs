//! App-side bridge from the toolkit-independent player presence core to the
//! existing Discord task. It calls the managed service directly and uses no
//! Tauri command or webview.

use tauri::Manager;

use super::{activity::DiscordButton, DiscordActivity, DiscordPresence};
use iluha_native_player::presence::{
    now_unix_ms, PlayerPresence, PresenceActivity, PresenceButton, PresenceMedia, PresencePlayback,
    PresenceSettings, PresenceTransport,
};
use iluha_native_player::{PlaybackPhase, PlaybackState};

/// Non-blocking transport backed by the existing [`DiscordPresence`] service.
struct DiscordTransport {
    app: tauri::AppHandle,
}

impl PresenceTransport for DiscordTransport {
    fn set(&self, activity: PresenceActivity) {
        if let Some(presence) = self.app.try_state::<DiscordPresence>() {
            presence.set_native(Some(activity.into()));
        }
    }

    fn clear(&self) {
        if let Some(presence) = self.app.try_state::<DiscordPresence>() {
            presence.set_native(None);
        }
    }
}

impl From<PresenceActivity> for DiscordActivity {
    fn from(activity: PresenceActivity) -> Self {
        Self {
            details: activity.details,
            state: activity.state,
            start_timestamp: activity.start_timestamp,
            end_timestamp: activity.end_timestamp,
            activity_type: activity.activity_type,
            buttons: activity.buttons.into_iter().map(Into::into).collect(),
        }
    }
}

impl From<PresenceButton> for DiscordButton {
    fn from(button: PresenceButton) -> Self {
        Self {
            label: button.label,
            url: button.url,
        }
    }
}

/// One controller for the lifetime of a native player window.
pub(crate) struct NativePlayerPresence {
    controller: PlayerPresence<DiscordTransport>,
}

impl NativePlayerPresence {
    pub(crate) fn new(app: tauri::AppHandle, parse_titles: bool) -> Self {
        // The service gates the pipe with the live opt-in. Keeping one local
        // snapshot lets enabling presence pick up a paused native player.
        let settings = PresenceSettings {
            enabled: true,
            parse_titles,
        };
        let controller = PlayerPresence::new(settings, DiscordTransport { app });
        Self { controller }
    }

    pub(crate) fn observe(&mut self, media: &PresenceMedia, state: &PlaybackState) {
        if matches!(state.phase, PlaybackPhase::Failed | PlaybackPhase::Closed) {
            self.close();
            return;
        }
        let Some(playback) = PresencePlayback::from_state(state)
            .filter(|_| !state.seeking && (state.position.is_some() || state.live))
        else {
            return;
        };
        let now = now_unix_ms();
        self.controller.set_media(Some(media), now);
        self.controller.observe(playback, now);
    }

    pub(crate) fn close(&mut self) {
        self.controller.close();
    }
}
