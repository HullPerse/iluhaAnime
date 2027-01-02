use super::{Player, SkipSource};
use crate::{
    ChapterMark, DetectedMark, PlaybackSection, SectionAudio, SectionFilterMode, SectionIdentity,
    SectionKind, SectionMode, SectionRequest,
};
use gpui::{Context, Window};
use iluha_native_player::{
    LocalSidecars, PlaybackPhase, PlaybackState, TrackSelection,
    sections::{SectionSource, resolve},
    ui_host::{Chapter, Track, TrackKind},
};
use std::path::PathBuf;
use std::time::Instant;
use tokio_util::sync::{CancellationToken, DropGuard};

#[derive(Clone, PartialEq, Eq, Debug)]
struct Audio {
    id: i64,
    source: SectionAudio,
    delay_millis: i64,
}

fn strip_verbatim(path: &str) -> &str {
    path.strip_prefix(r"\\?\").unwrap_or(path)
}

fn same_sidecar_path(reported: &str, sidecar: &str) -> bool {
    let reported = strip_verbatim(reported);
    let sidecar = strip_verbatim(sidecar);
    reported.eq_ignore_ascii_case(sidecar)
}

fn selected_audio_track<'a>(
    state: &'a PlaybackState,
    sidecars: Option<&LocalSidecars>,
) -> Option<&'a Track> {
    let tracks = &state.media_info.as_ref()?.tracks;
    match state.audio? {
        TrackSelection::Id(id) => tracks
            .iter()
            .find(|track| track.kind == TrackKind::Audio && track.id == id),
        TrackSelection::External(selected) => {
            // The engine publishes external selections as sidecar list indices,
            // while libmpv reports the currently selected track in media_info.
            let sidecar = sidecars?.audio.get(selected.file)?;
            tracks
                .iter()
                .filter(|track| {
                    track.kind == TrackKind::Audio
                        && track
                            .external_filename
                            .as_deref()
                            .is_some_and(|path| same_sidecar_path(path, sidecar))
                })
                .nth(selected.stream)
        }
        TrackSelection::Off | TrackSelection::Automatic => None,
    }
}

fn selected_audio(state: &PlaybackState, sidecars: Option<&LocalSidecars>) -> Option<Audio> {
    if state.phase != PlaybackPhase::Ready || state.live || state.eof {
        return None;
    }
    let track = selected_audio_track(state, sidecars)?;
    let delay = state.audio_delay.unwrap_or(0.0);
    if !delay.is_finite() || delay.abs() > 300.0 {
        return None;
    }
    let delay_millis = (delay * 1000.0).round() as i64;
    let language = track.lang.clone();
    let title = track.title.clone();
    let external = track
        .external_filename
        .as_deref()
        .is_some_and(|path| !path.is_empty());
    let source = if track.external || external {
        let path = track
            .external_filename
            .as_deref()
            .filter(|path| !path.is_empty())
            .map(PathBuf::from)?;
        if !path.is_absolute() {
            return None;
        }
        let stream_index = match track.stream_index {
            Some(index) if index >= 0 => Some(usize::try_from(index).ok()?),
            None => None,
            _ => return None,
        };
        // Ambiguous external files with several tracks and no libmpv stream
        // index are resolved by the host only if exactly one track exists.
        SectionAudio::External {
            path,
            stream_index,
            language,
            title,
        }
    } else {
        let stream_index = track
            .stream_index
            .filter(|index| *index >= 0)
            .and_then(|index| usize::try_from(index).ok())?;
        SectionAudio::Embedded {
            stream_index,
            language,
            title,
        }
    };
    Some(Audio {
        id: track.id,
        source,
        delay_millis,
    })
}

pub(super) struct Detection {
    audio: Audio,
    token: CancellationToken,
    _cancel_on_drop: DropGuard,
    sections: Vec<PlaybackSection>,
}

impl Detection {
    pub(super) fn cancel(&self) {
        self.token.cancel();
    }
}

impl Player {
    pub(super) fn invalidate_sections(&mut self) {
        self.section_detection.take();
        if self
            .chapter_prompt
            .as_ref()
            .is_some_and(|prompt| matches!(prompt.source, SkipSource::Detected(..)))
        {
            self.chapter_prompt = None;
            self.chapter_prompt_timer.take();
        }
    }

    pub(super) fn queue_sections_changed(&mut self, window: &Window, cx: &mut Context<Self>) {
        self.invalidate_sections();
        self.refresh_sections(&self.session.state(), window, cx);
    }

    pub(super) fn refresh_sections(
        &mut self,
        state: &PlaybackState,
        window: &Window,
        cx: &mut Context<Self>,
    ) {
        if self.session.section_analysis.is_none() {
            return;
        }
        let audio = selected_audio(state, self.session.restart.1.sidecars.as_ref())
            .filter(|_| !self.switching && self.queue.files.len() > 1);
        if self
            .section_detection
            .as_ref()
            .map(|request| &request.audio)
            == audio.as_ref()
        {
            return;
        }
        self.invalidate_sections();

        let (Some(audio), Some(current), Some(analysis)) =
            (audio, self.queue.index, &self.session.section_analysis)
        else {
            return;
        };
        let token = CancellationToken::new();
        let reply = (analysis.detect)(
            SectionRequest {
                files: self.queue.files.clone(),
                current,
                audio: audio.source.clone(),
                delay_millis: audio.delay_millis,
            },
            token.clone(),
        );
        self.section_detection = Some(Detection {
            audio: audio.clone(),
            token: token.clone(),
            _cancel_on_drop: token.clone().drop_guard(),
            sections: Vec::new(),
        });
        cx.spawn_in(window, async move |player, cx| {
            let Ok(sections) = reply.recv().await else {
                return;
            };
            let _ = player.update_in(cx, |player, window, cx| {
                let state = player.session.state();
                if token.is_cancelled()
                    || selected_audio(&state, player.session.restart.1.sidecars.as_ref()).as_ref()
                        != Some(&audio)
                {
                    return;
                }
                if let Some(active) = &mut player.section_detection {
                    active.sections = sections;
                    player.update_chapter_prompt(&state, window, cx);
                    cx.notify();
                }
            });
        })
        .detach();
    }

    pub(super) fn skip_target(
        &self,
        chapters: &[Chapter],
        position: f64,
        duration: f64,
    ) -> Option<(SkipSource, f64, bool)> {
        let analysis = self.session.section_analysis.as_ref();
        let mode = analysis.map_or(SectionMode::Off, |analysis| analysis.mode);
        let filter = analysis.map_or(SectionFilterMode::On, |analysis| analysis.filter);
        let empty_identity = SectionIdentity::new(None, None);
        let identity = analysis.map_or(&empty_identity, |analysis| &analysis.identity);
        let provider = match &self.session.restart.0 {
            crate::Media::Hls { variant, .. } => variant.provider_sections.as_slice(),
            _ => analysis.map_or(&[][..], |analysis| analysis.provider.as_slice()),
        };
        let chapter_marks: Vec<ChapterMark> = chapters
            .iter()
            .map(|chapter| ChapterMark {
                title: chapter.title.clone(),
                time: chapter.time,
            })
            .collect();
        let detected: Vec<DetectedMark> = self
            .section_detection
            .as_ref()
            .map_or(&[][..], |detection| detection.sections.as_slice())
            .iter()
            .map(|section| DetectedMark {
                kind: section.kind,
                start: section.start,
                end: section.end,
                confidence: section.confidence,
            })
            .collect();
        let resolved = resolve(
            mode,
            filter,
            identity,
            duration,
            &chapter_marks,
            provider,
            &detected,
        );
        let active = resolved
            .iter()
            .rev()
            .find(|section| section.start <= position && position < section.end)?;
        let source = match active.source {
            SectionSource::Provider(index) => {
                SkipSource::Provider(index, active.kind.unwrap_or(SectionKind::Opening))
            }
            SectionSource::Chapter(index) => SkipSource::Chapter(index),
            SectionSource::Detected(index) => {
                SkipSource::Detected(index, active.kind.unwrap_or(SectionKind::Opening))
            }
        };
        let end = active.end.min(duration);
        let offer_next = matches!(active.source, SectionSource::Chapter(index) if index + 1 == chapters.len())
            && active.kind == Some(SectionKind::Ending);
        Some((source, end, offer_next))
    }

    pub(super) fn skip_prompt_is_current(&self, source: SkipSource, shown: Instant) -> bool {
        self.chapter_prompt
            .as_ref()
            .is_some_and(|prompt| prompt.source == source && prompt.shown == shown)
            && (!matches!(source, SkipSource::Detected(..))
                || self.section_detection.as_ref().is_some_and(|active| {
                    !active.token.is_cancelled()
                        && selected_audio(
                            &self.session.state(),
                            self.session.restart.1.sidecars.as_ref(),
                        )
                        .as_ref()
                            == Some(&active.audio)
                }))
    }
}

#[cfg(test)]
mod tests {
    use super::{SectionAudio, selected_audio};
    use iluha_native_player::{
        PlaybackPhase, PlaybackState, TrackSelection,
        ui_host::{MediaInfo, Track, TrackKind},
    };
    use std::sync::Arc;

    fn track(id: i64, external: bool) -> Track {
        Track {
            codec: String::new(),
            channels: None,
            default: false,
            forced: false,
            id,
            kind: TrackKind::Audio,
            lang: "jpn".into(),
            title: "Main".into(),
            selected: true,
            stream_index: Some(1),
            external,
            external_filename: None,
            provider: false,
        }
    }

    fn state(track: Track, delay: Option<f64>) -> PlaybackState {
        PlaybackState {
            phase: PlaybackPhase::Ready,
            audio: Some(TrackSelection::Id(track.id)),
            audio_delay: delay,
            media_info: Some(Arc::new(MediaInfo {
                tracks: vec![track],
                chapters: Vec::new(),
                width: None,
            })),
            ..PlaybackState::default()
        }
    }

    #[test]
    fn embedded_track_and_delay_identify_the_detection_request() {
        let base = selected_audio(&state(track(2, false), Some(0.125)), None).expect("audio");
        assert_eq!(base.delay_millis, 125);
        assert_eq!(
            base.source,
            SectionAudio::Embedded {
                stream_index: 1,
                language: "jpn".into(),
                title: "Main".into(),
            }
        );
        let changed = selected_audio(&state(track(2, false), Some(0.25)), None).expect("audio");
        assert_ne!(base, changed);
        let other_track =
            selected_audio(&state(track(3, false), Some(0.125)), None).expect("audio");
        assert_ne!(base, other_track);
        assert!(selected_audio(&state(track(2, false), Some(301.0)), None).is_none());
        assert!(selected_audio(&state(track(2, false), Some(f64::NAN)), None).is_none());
    }

    #[test]
    fn external_track_uses_its_path_and_allows_a_unique_track_lookup() {
        let dir =
            std::env::temp_dir().join(format!("iluha-player-ui-sections-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let path = dir.join("Show S01E01.rus.flac");
        std::fs::write(&path, b"audio").expect("write audio");
        let mut external = track(5, true);
        external.external_filename = Some(path.to_string_lossy().into_owned());
        external.stream_index = Some(3);
        let audio =
            selected_audio(&state(external.clone(), Some(-0.5)), None).expect("external audio");
        assert_eq!(
            audio.source,
            SectionAudio::External {
                path: path.clone(),
                stream_index: Some(3),
                language: "jpn".into(),
                title: "Main".into(),
            }
        );
        assert_eq!(audio.delay_millis, -500);

        external.stream_index = None;
        let ambiguous =
            selected_audio(&state(external.clone(), None), None).expect("unique fallback");
        assert_eq!(
            ambiguous.source,
            SectionAudio::External {
                path,
                stream_index: None,
                language: "jpn".into(),
                title: "Main".into(),
            }
        );
        external.external_filename = Some("relative.flac".into());
        assert!(selected_audio(&state(external.clone(), None), None).is_none());
        external.external_filename = None;
        assert!(selected_audio(&state(external, None), None).is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn embedded_track_without_stream_index_is_not_guessed() {
        let mut embedded = track(2, false);
        embedded.stream_index = None;
        assert!(selected_audio(&state(embedded, None), None).is_none());
    }
}
