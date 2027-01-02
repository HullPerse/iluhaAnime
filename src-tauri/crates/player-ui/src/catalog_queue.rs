use super::{EndAction, Player, TrackKind, stream_recovery::Recovery};
use crate::{CatalogEpisodeOpen, CatalogEpisodes};
use gpui::{Context, Window};
use iluha_native_player::{PlaybackPhase, PlaybackState, TrackSelection};
use tokio_util::sync::{CancellationToken, DropGuard};

pub(super) struct Request {
    index: usize,
    quality: String,
    voice_id: String,
    token: CancellationToken,
    _cancel_on_drop: DropGuard,
    result: async_channel::Receiver<Result<CatalogEpisodeOpen, String>>,
}

impl Request {
    pub(super) fn cancel(&self) {
        self.token.cancel();
    }
}

impl Player {
    pub(super) fn catalog_episodes(&self) -> Option<&CatalogEpisodes> {
        self.stream.as_ref()?.episodes.as_ref()
    }

    fn catalog_request(&mut self, index: usize) -> Option<&Request> {
        let stream = self.stream.as_ref()?;
        let episodes = stream.episodes.as_ref()?;
        if index >= episodes.labels.len() || index == episodes.selected {
            return None;
        }
        let quality = &stream
            .renditions
            .variants
            .get(stream.renditions.selected)?
            .label;
        let voice_id = &stream.renditions.voice_id;
        if self.catalog_request.as_ref().is_none_or(|request| {
            request.index != index || request.quality != *quality || request.voice_id != *voice_id
        }) {
            self.catalog_request.take();
            let token = CancellationToken::new();
            self.catalog_request = Some(Request {
                index,
                quality: quality.clone(),
                voice_id: voice_id.clone(),
                result: (episodes.resolve)(index, quality.clone(), voice_id.clone(), token.clone()),
                _cancel_on_drop: token.clone().drop_guard(),
                token,
            });
        }
        self.catalog_request.as_ref()
    }

    pub(super) fn poll_catalog_queue(
        &mut self,
        state: &PlaybackState,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> bool {
        let Some(episodes) = self.catalog_episodes() else {
            return false;
        };
        if state.phase != PlaybackPhase::Ready {
            return false;
        }
        let next = episodes.selected + 1;
        let count = episodes.labels.len();
        let prefetch = episodes.prefetch;
        if state.eof {
            if self.end_action == EndAction::Next
                && !self.catalog_eof_requested
                && next < count
                && !self
                    .stream
                    .as_ref()
                    .is_some_and(|stream| stream.resolving_voice)
            {
                self.catalog_eof_requested = true;
                self.open_catalog_episode(next, window, cx);
                return true;
            }
        } else {
            self.catalog_eof_requested = false;
            if prefetch
                && self.end_action == EndAction::Next
                && !state.live
                && !state.seeking
                && state
                    .duration_seconds
                    .zip(state.position)
                    .is_some_and(|(duration, position)| {
                        (0.0..=30.0).contains(&(duration - position.seconds))
                    })
                && !self
                    .stream
                    .as_ref()
                    .is_some_and(|stream| stream.resolving_voice)
            {
                self.catalog_request(next);
            }
        }
        false
    }

    pub(super) fn open_catalog_episode(
        &mut self,
        index: usize,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.switching
            || self
                .stream
                .as_ref()
                .is_some_and(|stream| stream.resolving_voice)
        {
            return;
        }
        let Some(request) = self.catalog_request(index) else {
            return;
        };
        let receiver = request.result.clone();
        let token = request.token.clone();
        if let Some(stream) = &mut self.stream {
            stream.resolving_voice = true;
        }
        cx.spawn_in(window, async move |player, cx| {
            let result = receiver.recv().await;
            let _ = player.update_in(cx, |player, window, cx| {
                if token.is_cancelled() {
                    return;
                }
                player.catalog_request.take();
                let Some(stream) = &mut player.stream else {
                    return;
                };
                stream.resolving_voice = false;
                let mut opened = match result {
                    Ok(Ok(value)) => value,
                    Ok(Err(error)) => {
                        player.session.report_error(error);
                        cx.notify();
                        return;
                    }
                    Err(_) => {
                        player
                            .session
                            .report_error("Не удалось подготовить эпизод".into());
                        cx.notify();
                        return;
                    }
                };
                let current = player.session.state();
                let had_subtitle_tracks = current.media_info.as_ref().is_some_and(|info| {
                    info.tracks.iter().any(|track| track.kind == TrackKind::Sub)
                });
                // Prefetch may have resolved before the last track selection. Use the
                // active episode's choices with the new episode's own watch position.
                opened.resume.audio = current.audio;
                let selected_provider = current.provider_subtitle.as_ref();
                if selected_provider.is_some() {
                    opened.resume.subtitles = None;
                } else if had_subtitle_tracks && current.subtitles.is_some() {
                    opened.resume.subtitles = current.subtitles;
                }
                opened.resume.media_info = current.media_info;
                if let Some(episodes) = &mut stream.episodes {
                    episodes.selected = index;
                }
                player.catalog_eof_requested = false;
                player.device_recoveries = 0;
                stream.recovery = Recovery::default();
                let smtc = opened.playback.smtc.clone().unwrap_or_else(|| {
                    iluha_native_player::smtc::SmtcMedia::Stream {
                        title: opened.playback.title.clone(),
                        episode_number: None,
                        episode_title: String::new(),
                    }
                });
                stream.smtc.clone_from(&smtc);
                stream.renditions = opened.playback.renditions;
                stream.voices = opened.playback.voices;
                stream.observe = Some(opened.observe);
                stream.subtitle_pending = if let Some(track) = selected_provider {
                    stream
                        .renditions
                        .subtitle_index(&track.id, &track.language)
                        .or_else(|| stream.renditions.default_subtitle())
                } else if opened.resume.subtitles != Some(TrackSelection::Off)
                    && opened.resume.provider_subtitle.is_none()
                {
                    stream.renditions.default_subtitle()
                } else {
                    None
                };
                let quality = stream.renditions.selected;
                opened.resume.volume = current.volume;
                opened.resume.muted = current.muted;
                opened.resume.speed = current.speed;
                player.title = opened.playback.title;
                window.set_window_title(&player.title);
                player.set_smtc_media(Some(smtc));
                player.open_rendition(quality, opened.resume, window, cx);
            });
        })
        .detach();
        cx.notify();
    }
}
