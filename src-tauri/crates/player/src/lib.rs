#![cfg(windows)]

mod controls;
mod engine;
pub mod media;
mod menu;
pub mod presence;
pub mod preview;
mod render;
pub mod sections;
pub mod smtc;
mod state;
mod timeline;
mod tracks;
mod window;

pub use tracks::normalize_language as normalize_track_language;

#[cfg(feature = "ui-host")]
pub mod ui_host {
    pub use crate::engine::{Command, CommandSender, Engine, RenderContext, Seek, Worker};
    pub use crate::state::{Chapter, MediaInfo, Track, TrackKind};
}

pub use state::{
    AudioDevice, Decoder, ExternalTrack, HlsOptions, HttpOptions, LocalSidecars, OutputSettings,
    PlaybackPhase, PlaybackProfile, PlaybackSettings, PlaybackState, PositionSample,
    ProviderSubtitle, ReleaseResume, SeekWindow, StreamBuffer, StreamChoice, TimelinePosition,
    TrackIdentity, TrackPreference, TrackSelection,
};

use std::path::Path;

/// Runs the native player on the calling thread until its window closes.
pub fn play_local(dll: &Path, file: &Path, muted: bool) -> Result<(), Box<dyn std::error::Error>> {
    play_local_with_observer(dll, file, muted, |_| {})
}

/// Delivers coalesced snapshots on the calling window thread. Keep the observer brief.
pub fn play_local_with_observer(
    dll: &Path,
    file: &Path,
    muted: bool,
    observer: impl FnMut(PlaybackState),
) -> Result<(), Box<dyn std::error::Error>> {
    play_local_configured(
        dll,
        file,
        PlaybackSettings {
            muted,
            ..PlaybackSettings::default()
        },
        None,
        observer,
    )
}

pub fn play_local_configured(
    dll: &Path,
    file: &Path,
    settings: PlaybackSettings,
    resume: Option<PlaybackState>,
    observer: impl FnMut(PlaybackState),
) -> Result<(), Box<dyn std::error::Error>> {
    play_local_with_sidecars(dll, file, settings, resume, None, observer)
}

/// When supplied, the sidecar lists replace libmpv's automatic local discovery.
pub fn play_local_with_sidecars(
    dll: &Path,
    file: &Path,
    settings: PlaybackSettings,
    resume: Option<PlaybackState>,
    sidecars: Option<&LocalSidecars>,
    observer: impl FnMut(PlaybackState),
) -> Result<(), Box<dyn std::error::Error>> {
    play_local_with_options(
        dll,
        file,
        LocalPlayback {
            settings,
            resume,
            sidecars,
            release: None,
            context_menu: false,
        },
        observer,
    )
}

pub struct LocalPlayback<'a> {
    pub settings: PlaybackSettings,
    pub resume: Option<PlaybackState>,
    pub sidecars: Option<&'a LocalSidecars>,
    pub release: Option<ReleaseResume>,
    pub context_menu: bool,
}

pub fn play_local_with_options(
    dll: &Path,
    file: &Path,
    options: LocalPlayback<'_>,
    observer: impl FnMut(PlaybackState),
) -> Result<(), Box<dyn std::error::Error>> {
    options.settings.validate()?;
    if !dll.is_absolute() || !file.is_absolute() {
        return Err("Both paths must be absolute".into());
    }
    let dll = dll.canonicalize()?;
    let file = file.canonicalize()?;
    if !dll.is_file() || !file.is_file() {
        return Err("Both paths must refer to existing files".into());
    }
    let file = file
        .to_str()
        .ok_or("Media path is not representable as UTF-8")?;
    window::run(&dll, file, options, observer)
}
