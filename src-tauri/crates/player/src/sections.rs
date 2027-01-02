//! Canonical OP/ED vocabulary, section validation and source priority policy.
//!
//! The legacy player merges detected sections with the embedded chapter list in
//! `detected.sections.utils.ts`. Provider markers are added as a higher-priority
//! marker source, while Off/Missing/Prefer keep the legacy semantics:
//! - Off: source markers only (provider markers and embedded chapters).
//! - Missing: detections only for kinds that have no source marker of that kind.
//! - Prefer: accepted detections replace source markers of the same kind.
//!
//! All rules live here instead of UI code or TypeScript. All ranges are checked
//! for finite values, positive duration, kind limits, episode bounds and overlap.

use serde::{Deserialize, Serialize};
use std::fmt;

pub const MIN_CONFIDENCE: f64 = 0.92;
pub const RANGE_TOLERANCE: f64 = 0.1;
const EPSILON: f64 = 0.000_001;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SectionKind {
    Intro,
    Opening,
    Ending,
}

impl SectionKind {
    pub fn from_label(label: &str) -> Option<Self> {
        match label.trim().to_ascii_lowercase().as_str() {
            "intro" => Some(Self::Intro),
            "opening" => Some(Self::Opening),
            "ending" => Some(Self::Ending),
            _ => None,
        }
    }

    pub const fn label(self) -> &'static str {
        match self {
            Self::Intro => "intro",
            Self::Opening => "opening",
            Self::Ending => "ending",
        }
    }

    pub const fn limits(self) -> (f64, f64) {
        match self {
            Self::Intro => (5.0, 49.0),
            Self::Opening => (5.0, 120.0),
            Self::Ending => (20.0, 120.0),
        }
    }
}

impl fmt::Display for SectionKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.label())
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SectionMode {
    #[default]
    Off,
    Missing,
    Prefer,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SectionFilterMode {
    Off,
    Percent,
    #[default]
    On,
}

impl SectionFilterMode {
    pub fn accepts(self, confidence: f64) -> bool {
        confidence.is_finite() && (self != Self::On || confidence >= MIN_CONFIDENCE)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SectionSource {
    Provider(usize),
    Chapter(usize),
    Detected(usize),
}

#[derive(Clone, Debug, PartialEq)]
pub struct ResolvedSection {
    pub kind: Option<SectionKind>,
    pub start: f64,
    pub end: f64,
    pub source: SectionSource,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SectionIdentity {
    pub episode_key: Option<String>,
    pub timeline_key: Option<String>,
}

impl SectionIdentity {
    pub fn new(episode_key: Option<String>, timeline_key: Option<String>) -> Self {
        Self {
            episode_key,
            timeline_key,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct ChapterMark {
    pub title: String,
    pub time: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ProviderMarker {
    pub episode_key: Option<String>,
    pub timeline_key: Option<String>,
    pub kind: SectionKind,
    pub start: f64,
    pub end: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct DetectedMark {
    pub kind: SectionKind,
    pub start: f64,
    pub end: f64,
    pub confidence: f64,
}

// Outer None means the title is not a skippable chapter. Some(None) is a
// recognized non-OP/ED category such as a preview, recap or intermission.
pub fn classify_title(title: &str) -> Option<Option<SectionKind>> {
    let title = title.to_lowercase();
    let words = || title.split(|character: char| !character.is_alphanumeric());
    let short = |prefix| {
        words().any(|word| {
            word.strip_prefix(prefix)
                .is_some_and(|suffix| suffix.bytes().all(|byte| byte.is_ascii_digit()))
        })
    };
    let any = |labels: &[&str]| labels.iter().any(|label| title.contains(label));
    let opening =
        short("op") || words().any(|word| word == "opening") || any(&["опенинг", "заставка"]);
    let ending = short("ed")
        || words().any(|word| word == "ending")
        || any(&["credits", "outro", "эндинг", "аутро", "концовка", "титры"]);
    let intro = any(&["intro", "интро", "вступление"]);
    let other = any(&[
        "preview",
        "next episode",
        "next time",
        "next week",
        "превью",
        "анонс",
        "следующ",
        "intermission",
        "interlude",
        "interval",
        "перерыв",
        "антракт",
        "recap",
        "рекап",
        "ранее",
    ]);
    if opening {
        Some(Some(SectionKind::Opening))
    } else if ending {
        Some(Some(SectionKind::Ending))
    } else if intro {
        Some(Some(SectionKind::Intro))
    } else {
        other.then_some(None)
    }
}

fn overlaps(a_start: f64, a_end: f64, b_start: f64, b_end: f64) -> bool {
    a_start < b_end - EPSILON && b_start < a_end - EPSILON
}

fn valid_bounds(start: f64, end: f64, duration: f64) -> bool {
    start.is_finite()
        && end.is_finite()
        && duration.is_finite()
        && duration > 0.0
        && start >= 0.0
        && end > start
        && end <= duration + RANGE_TOLERANCE
        && start < duration + RANGE_TOLERANCE
}

fn valid_kind_range(kind: SectionKind, start: f64, end: f64) -> bool {
    let (min, max) = kind.limits();
    let length = end - start;
    length.is_finite() && length >= min && length <= max
}

fn provider_matches_identity(identity: &SectionIdentity, marker: &ProviderMarker) -> bool {
    if let Some(current) = identity.episode_key.as_deref() {
        if marker.episode_key.as_deref() != Some(current) {
            return false;
        }
    } else if marker.episode_key.is_some() {
        return false;
    }
    match (
        identity.timeline_key.as_deref(),
        marker.timeline_key.as_deref(),
    ) {
        (Some(current), Some(marker)) => current == marker,
        (Some(_), None) => true,
        (None, Some(_)) => false,
        (None, None) => true,
    }
}

fn chapter_spans(
    chapters: &[ChapterMark],
    duration: f64,
) -> Vec<(usize, Option<SectionKind>, f64, f64)> {
    let mut ordered: Vec<(usize, f64, &str)> = chapters
        .iter()
        .enumerate()
        .filter(|(_, chapter)| {
            chapter.time.is_finite()
                && chapter.time >= 0.0
                && chapter.time < duration + RANGE_TOLERANCE
        })
        .map(|(index, chapter)| (index, chapter.time, chapter.title.as_str()))
        .collect();
    ordered.sort_by(|left, right| left.1.total_cmp(&right.1).then(left.0.cmp(&right.0)));
    let mut spans = Vec::with_capacity(ordered.len());
    for (position, (index, start, title)) in ordered.iter().enumerate() {
        let end = ordered
            .get(position + 1)
            .map_or(duration, |next| next.1.min(duration));
        if end <= *start {
            continue;
        }
        let Some(category) = classify_title(title) else {
            continue;
        };
        spans.push((*index, category, *start, end));
    }
    spans
}

/// Resolve provider markers, embedded chapters and automatic detections into
/// validated, non-overlapping markers for the current episode.
pub fn resolve(
    mode: SectionMode,
    filter: SectionFilterMode,
    identity: &SectionIdentity,
    duration: f64,
    chapters: &[ChapterMark],
    provider: &[ProviderMarker],
    detected: &[DetectedMark],
) -> Vec<ResolvedSection> {
    let mut source: Vec<ResolvedSection> = Vec::new();

    // Provider markers have priority over embedded chapters.
    let mut provider_candidates: Vec<(usize, &ProviderMarker)> = provider
        .iter()
        .enumerate()
        .filter(|(_, marker)| {
            provider_matches_identity(identity, marker)
                && valid_bounds(marker.start, marker.end, duration)
                && valid_kind_range(marker.kind, marker.start, marker.end)
        })
        .collect();
    provider_candidates.sort_by(|left, right| left.1.start.total_cmp(&right.1.start));
    for (index, marker) in provider_candidates {
        if source
            .iter()
            .any(|accepted| overlaps(accepted.start, accepted.end, marker.start, marker.end))
        {
            continue;
        }
        source.push(ResolvedSection {
            kind: Some(marker.kind),
            start: marker.start,
            end: marker.end,
            source: SectionSource::Provider(index),
        });
    }

    for (index, kind, start, end) in chapter_spans(chapters, duration) {
        if source
            .iter()
            .any(|accepted| overlaps(accepted.start, accepted.end, start, end))
        {
            continue;
        }
        source.push(ResolvedSection {
            kind,
            start,
            end,
            source: SectionSource::Chapter(index),
        });
    }
    source.sort_by(|left, right| left.start.total_cmp(&right.start));

    let mut detected_accepted: Vec<(usize, DetectedMark)> = Vec::new();
    if mode != SectionMode::Off {
        let mut candidates: Vec<(usize, DetectedMark)> = detected
            .iter()
            .cloned()
            .enumerate()
            .filter(|(_, mark)| {
                valid_bounds(mark.start, mark.end, duration)
                    && valid_kind_range(mark.kind, mark.start, mark.end)
                    && filter.accepts(mark.confidence)
            })
            .collect();
        candidates.sort_by(|left, right| {
            right
                .1
                .confidence
                .total_cmp(&left.1.confidence)
                .then(left.0.cmp(&right.0))
        });
        for (index, mark) in candidates {
            let source_same_kind = source
                .iter()
                .any(|accepted| accepted.kind == Some(mark.kind));
            if mode == SectionMode::Missing && source_same_kind {
                continue;
            }
            let conflicts_source = source.iter().any(|accepted| {
                overlaps(accepted.start, accepted.end, mark.start, mark.end)
                    && (mode == SectionMode::Missing || accepted.kind != Some(mark.kind))
            });
            if conflicts_source {
                continue;
            }
            if detected_accepted
                .iter()
                .any(|(_, accepted)| overlaps(accepted.start, accepted.end, mark.start, mark.end))
            {
                continue;
            }
            detected_accepted.push((index, mark));
        }
    }

    if mode == SectionMode::Prefer {
        let replaced: Vec<SectionKind> = detected_accepted
            .iter()
            .map(|(_, mark)| mark.kind)
            .collect();
        source.retain(|section| section.kind.is_none_or(|kind| !replaced.contains(&kind)));
    }

    let mut resolved = source;
    resolved.extend(
        detected_accepted
            .into_iter()
            .map(|(index, mark)| ResolvedSection {
                kind: Some(mark.kind),
                start: mark.start,
                end: mark.end,
                source: SectionSource::Detected(index),
            }),
    );
    resolved.sort_by(|left, right| {
        left.start
            .total_cmp(&right.start)
            .then(left.end.total_cmp(&right.end))
    });
    resolved
}

#[cfg(test)]
mod tests {
    use super::{
        ChapterMark, DetectedMark, ProviderMarker, SectionFilterMode, SectionIdentity, SectionKind,
        SectionMode, SectionSource, classify_title, resolve,
    };

    fn identity() -> SectionIdentity {
        SectionIdentity::new(Some("episode:7".into()), Some("timeline:a".into()))
    }

    fn chapter(title: &str, time: f64) -> ChapterMark {
        ChapterMark {
            title: title.into(),
            time,
        }
    }

    fn detected(kind: SectionKind, start: f64, end: f64, confidence: f64) -> DetectedMark {
        DetectedMark {
            kind,
            start,
            end,
            confidence,
        }
    }

    fn provider(kind: SectionKind, start: f64, end: f64) -> ProviderMarker {
        ProviderMarker {
            episode_key: Some("episode:7".into()),
            timeline_key: Some("timeline:a".into()),
            kind,
            start,
            end,
        }
    }

    #[test]
    fn classifies_multilingual_and_numbered_labels_without_false_positives() {
        for title in ["Opening", "OP", "OP 2", "op_12", "Опенинг", "Заставка 1"] {
            assert_eq!(
                classify_title(title),
                Some(Some(SectionKind::Opening)),
                "{title}"
            );
        }
        for title in ["Ending", "ED 3", "ed-02", "Credits", "Эндинг", "Титры"] {
            assert_eq!(
                classify_title(title),
                Some(Some(SectionKind::Ending)),
                "{title}"
            );
        }
        for title in ["Intro", "Интро", "Вступление"] {
            assert_eq!(
                classify_title(title),
                Some(Some(SectionKind::Intro)),
                "{title}"
            );
        }
        for title in ["Preview", "Next episode", "Recap", "Перерыв"] {
            assert_eq!(classify_title(title), Some(None), "{title}");
        }
        for title in ["Episode 1", "Developer", "Open", "Edited", "Progress"] {
            assert_eq!(classify_title(title), None, "{title}");
        }
    }

    #[test]
    fn off_uses_provider_then_chapters_and_ignores_detection() {
        let chapters = vec![chapter("Opening", 10.0), chapter("Ending", 1200.0)];
        let provider_markers = vec![provider(SectionKind::Opening, 12.0, 102.0)];
        let detections = vec![detected(SectionKind::Opening, 30.0, 120.0, 0.99)];
        let resolved = resolve(
            SectionMode::Off,
            SectionFilterMode::On,
            &identity(),
            1400.0,
            &chapters,
            &provider_markers,
            &detections,
        );
        assert_eq!(resolved.len(), 2, "{resolved:?}");
        assert_eq!(resolved[0].source, SectionSource::Provider(0));
        assert_eq!((resolved[0].start, resolved[0].end), (12.0, 102.0));
        assert_eq!(resolved[1].source, SectionSource::Chapter(1));
        assert_eq!(resolved[1].kind, Some(SectionKind::Ending));
    }

    #[test]
    fn missing_adds_only_absent_kinds_and_rejects_overlaps() {
        let chapters = vec![
            chapter("Opening", 10.0),
            chapter("Episode", 120.0),
            chapter("Ending", 1200.0),
        ];
        let detections = vec![
            detected(SectionKind::Opening, 30.0, 120.0, 0.99),
            detected(SectionKind::Intro, 0.0, 9.0, 0.99),
            detected(SectionKind::Ending, 1300.0, 1390.0, 0.99),
        ];
        let resolved = resolve(
            SectionMode::Missing,
            SectionFilterMode::On,
            &identity(),
            1400.0,
            &chapters,
            &[],
            &detections,
        );
        assert_eq!(resolved.len(), 3, "{resolved:?}");
        assert!(
            resolved
                .iter()
                .all(|section| section.source != SectionSource::Detected(0))
        );
        let intro = resolved
            .iter()
            .find(|section| section.source == SectionSource::Detected(1))
            .expect("intro detected");
        assert_eq!(intro.kind, Some(SectionKind::Intro));
        assert_eq!(intro.end, 9.0);
    }

    #[test]
    fn prefer_replaces_same_kind_source_even_when_markers_differ() {
        let chapters = vec![chapter("Opening", 10.0), chapter("Ending", 1200.0)];
        let provider_markers = vec![provider(SectionKind::Opening, 20.0, 110.0)];
        let detections = vec![
            detected(SectionKind::Opening, 25.0, 115.0, 0.97),
            detected(SectionKind::Ending, 1290.0, 1380.0, 0.97),
        ];
        let resolved = resolve(
            SectionMode::Prefer,
            SectionFilterMode::On,
            &identity(),
            1400.0,
            &chapters,
            &provider_markers,
            &detections,
        );
        assert_eq!(resolved.len(), 2, "{resolved:?}");
        assert_eq!(resolved[0].source, SectionSource::Detected(0));
        assert_eq!((resolved[0].start, resolved[0].end), (25.0, 115.0));
        assert_eq!(resolved[1].source, SectionSource::Detected(1));
        assert_eq!((resolved[1].start, resolved[1].end), (1290.0, 1380.0));
    }

    #[test]
    fn rejects_wrong_episode_identity_bad_ranges_overlaps_and_low_confidence() {
        let chapters = vec![chapter("Opening", 10.0), chapter("Episode", 120.0)];
        let mut wrong_episode = provider(SectionKind::Ending, 1300.0, 1390.0);
        wrong_episode.episode_key = Some("episode:8".into());
        let wrong_timeline = ProviderMarker {
            timeline_key: Some("timeline:b".into()),
            ..provider(SectionKind::Ending, 1300.0, 1390.0)
        };
        let detections = vec![
            detected(SectionKind::Intro, 0.0, 9.0, 0.99),
            detected(SectionKind::Ending, 1300.0, 1301.0, 0.99),
            detected(SectionKind::Ending, 1300.0, 1390.0, 0.80),
            detected(SectionKind::Ending, 1300.0, 1390.0, 0.99),
            detected(SectionKind::Opening, 1250.0, 1290.0, 0.99),
        ];
        let resolved = resolve(
            SectionMode::Missing,
            SectionFilterMode::On,
            &identity(),
            1400.0,
            &chapters,
            &[wrong_episode, wrong_timeline],
            &detections,
        );
        // Opening chapter, intro detected (before the chapter), and ending
        // detected. The short range, low confidence, wrong episode/timeline and
        // duplicate opening are rejected.
        assert_eq!(resolved.len(), 3, "{resolved:?}");
        assert_eq!(resolved[0].source, SectionSource::Detected(0));
        assert_eq!(resolved[1].source, SectionSource::Chapter(0));
        assert_eq!(resolved[2].source, SectionSource::Detected(3));
    }

    #[test]
    fn percent_filter_keeps_low_confidence_and_rejects_invalid_values() {
        let detections = vec![
            detected(SectionKind::Opening, 10.0, 100.0, 0.5),
            detected(SectionKind::Ending, f64::NAN, 1300.0, 0.99),
            detected(SectionKind::Ending, 1300.0, 1390.0, f64::INFINITY),
        ];
        let resolved = resolve(
            SectionMode::Missing,
            SectionFilterMode::Percent,
            &identity(),
            1400.0,
            &[],
            &[],
            &detections,
        );
        assert_eq!(resolved.len(), 1, "{resolved:?}");
        assert_eq!(resolved[0].start, 10.0);
        assert_eq!(resolved[0].end, 100.0);
        let on = resolve(
            SectionMode::Missing,
            SectionFilterMode::On,
            &identity(),
            1400.0,
            &[],
            &[],
            &detections[..1],
        );
        assert!(on.is_empty());
    }

    #[test]
    fn same_kind_provider_beats_chapter_and_overlapping_chapter_is_dropped() {
        let chapters = vec![
            chapter("Opening", 10.0),
            chapter("Episode", 110.0),
            chapter("Ending", 1200.0),
        ];
        let provider_markers = vec![provider(SectionKind::Opening, 20.0, 110.0)];
        let resolved = resolve(
            SectionMode::Missing,
            SectionFilterMode::Off,
            &identity(),
            1400.0,
            &chapters,
            &provider_markers,
            &[],
        );
        assert_eq!(resolved.len(), 2, "{resolved:?}");
        assert_eq!(resolved[0].source, SectionSource::Provider(0));
        assert_eq!(resolved[1].kind, Some(SectionKind::Ending));
    }

    #[test]
    fn missing_rejects_detection_overlapping_a_different_source_kind() {
        let chapters = vec![chapter("Intro", 0.0)];
        let detections = vec![detected(SectionKind::Opening, 20.0, 110.0, 0.99)];
        let resolved = resolve(
            SectionMode::Missing,
            SectionFilterMode::On,
            &identity(),
            1400.0,
            &chapters,
            &[],
            &detections,
        );
        assert_eq!(resolved.len(), 1, "{resolved:?}");
        assert_eq!(resolved[0].source, SectionSource::Chapter(0));
    }
}
