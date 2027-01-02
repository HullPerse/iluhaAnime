use super::{Player, TrackKind, TrackSelection};
use crate::{HlsRenditions, HlsVariant};
use gpui::{Context, Window};
use iluha_native_player::{PlaybackPhase, PlaybackState};

#[derive(Default, PartialEq, Eq)]
pub(crate) enum Recovery {
    #[default]
    Available,
    Refreshed,
    Lowered,
}

impl Player {
    pub(super) fn recover_rendition(
        &mut self,
        state: &PlaybackState,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> bool {
        let Some(stream) = &mut self.stream else {
            return false;
        };
        if state.phase != PlaybackPhase::Failed || stream.resolving_voice {
            return false;
        }
        let current = &stream.renditions;
        if stream.recovery == Recovery::Available
            && let Some(refresh) = current.refresh.clone()
        {
            stream.recovery = Recovery::Refreshed;
            stream.resolving_voice = true;
            self.catalog_request.take();
            let quality = current.variants[current.selected].label.clone();
            let token = tokio_util::sync::CancellationToken::new();
            let resolved = refresh(quality, token.clone());
            let mut resume = state.clone();
            let task = cx.spawn_in(window, async move |entity, cx| {
                let result = resolved.recv().await;
                let _ = entity.update_in(cx, |player, window, cx| {
                    player.refresh_request.take();
                    let Some(stream) = &mut player.stream else {
                        return;
                    };
                    stream.resolving_voice = false;
                    if let Ok(Ok(renditions)) = result
                        && renditions.selected < renditions.variants.len()
                    {
                        let index = renditions.selected;
                        let pending = stream
                            .subtitle_pending
                            .and_then(|index| stream.renditions.subtitles.get(index))
                            .and_then(|track| renditions.subtitle_index(&track.id, &track.label));
                        stream.subtitle_pending = match resume.provider_subtitle.as_mut() {
                            Some(track) => {
                                // The cached file still serves this episode. Rebind its ID if
                                // the resolver rotated the subtitle URL along with the video.
                                if let Some(index) =
                                    renditions.subtitle_index(&track.id, &track.language)
                                    && renditions.subtitles[index].id != track.id
                                {
                                    std::sync::Arc::make_mut(track)
                                        .id
                                        .clone_from(&renditions.subtitles[index].id);
                                }
                                pending
                            }
                            None if resume.subtitles == Some(TrackSelection::Off) => None,
                            None if resume.subtitles == Some(TrackSelection::Automatic)
                                || resume.subtitles.is_none() =>
                            {
                                pending.or_else(|| renditions.default_subtitle())
                            }
                            None => pending,
                        };
                        stream.renditions = renditions;
                        player.open_rendition(index, resume, window, cx);
                    } else {
                        player.recover_rendition(&resume, window, cx);
                        cx.notify();
                    }
                });
            });
            self.refresh_request = Some((token.drop_guard(), task));
            cx.notify();
            return true;
        }
        if stream.recovery != Recovery::Lowered
            && let Some(index) = lower_rendition(current)
        {
            stream.recovery = Recovery::Lowered;
            self.open_rendition(index, state.clone(), window, cx);
            return true;
        }
        false
    }

    pub(super) fn open_rendition(
        &mut self,
        index: usize,
        mut resume: PlaybackState,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(stream) = &mut self.stream else {
            return;
        };
        let language = resume
            .media_info
            .as_ref()
            .and_then(|info| {
                info.tracks.iter().find(|track| {
                    track.kind == TrackKind::Audio
                        && match resume.audio {
                            Some(TrackSelection::Id(id)) => id == track.id,
                            Some(TrackSelection::Off) => false,
                            _ => track.selected,
                        }
                })
            })
            .filter(|track| !track.lang.is_empty())
            .map(|track| track.lang.clone());
        let subtitle_language = resume.media_info.as_ref().and_then(|info| {
            let Some(TrackSelection::Id(id)) = resume.subtitles else {
                return None;
            };
            info.tracks
                .iter()
                .find(|track| track.kind == TrackKind::Sub && track.id == id)
                .filter(|track| !track.lang.is_empty())
                .map(|track| track.lang.clone())
        });
        // Audio and subtitle IDs belong to one load.
        resume.audio = resume.audio.filter(|track| *track == TrackSelection::Off);
        resume.subtitles = resume
            .subtitles
            .filter(|track| *track == TrackSelection::Off);
        if resume.live {
            resume.position = None;
        }
        stream.renditions.selected = index;
        let variant = stream.renditions.variants[index].clone();
        let mut options = stream.renditions.options.clone();
        if let Some(language) = language {
            options.audio_language = language;
        }
        if let Some(language) = subtitle_language {
            options.subtitle_language = language;
        }
        let open = stream.open.clone();
        let observe = stream.observe.clone();
        self.replace_session(
            move || open(variant, options, resume, observe).map(Some),
            window,
            cx,
        );
    }
}

fn lower_rendition(renditions: &HlsRenditions) -> Option<usize> {
    let active = renditions.variants.get(renditions.selected)?;
    let active_height = height(active);
    renditions
        .variants
        .iter()
        .enumerate()
        .filter_map(|(index, variant)| {
            let (by_height, rank, ceiling) = match (height(variant), active_height) {
                (Some(rank), Some(ceiling)) => (true, u64::from(rank), u64::from(ceiling)),
                _ => (false, variant.bitrate?, active.bitrate?),
            };
            (rank < ceiling).then_some((index, by_height, rank))
        })
        .max_by_key(|(_, by_height, rank)| (*by_height, *rank))
        .map(|(index, _, _)| index)
}

fn height(variant: &HlsVariant) -> Option<u32> {
    let label = variant.label.trim();
    label.strip_suffix(['p', 'P']).unwrap_or(label).parse().ok()
}
