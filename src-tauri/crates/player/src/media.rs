//! Filename metadata for local playback. File and timeline identities belong to the host.

use media_parser::{MediaFileKind, MediaFileParse, MediaParser, segments::norm_for_compare};
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf, Prefix};
use std::sync::Arc;

#[derive(Debug, PartialEq, Eq, Hash)]
struct Series {
    title: String,
    season: Option<u32>,
    part: Option<u32>,
    year: Option<u32>,
    sequel: Option<u32>,
    arc: Option<String>,
    variant: Option<String>,
}

impl Series {
    fn new(parsed: &MediaFileParse, season: Option<u32>) -> Option<Self> {
        let title = norm_for_compare(&parsed.title);
        if !title.chars().any(char::is_alphabetic)
            || [season, parsed.part, parsed.sequel].contains(&Some(u32::MAX))
        {
            return None;
        }
        Some(Self {
            title,
            season,
            part: parsed.part,
            year: parsed.year,
            sequel: parsed.sequel,
            arc: parsed.arc.as_deref().map(norm_for_compare),
            variant: parsed.variant.as_deref().map(norm_for_compare),
        })
    }
}

struct Entry {
    path: PathBuf,
    parsed: Option<Arc<MediaFileParse>>,
    season: Option<u32>,
}

impl Entry {
    fn episode(&self) -> Option<u32> {
        let parsed = self.parsed.as_deref()?;
        let number = parsed.episode.number?;
        (self.path.is_absolute()
            && matches!(self.path.components().next(), Some(Component::Prefix(prefix))
                if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
            && parsed.kind == MediaFileKind::Tv
            && parsed.special.is_none()
            && parsed.sidecar.is_none()
            && number != 0
            && number != u32::MAX
            && parsed.episode.number_alt.is_none_or(|end| end == number)
            && parsed.episode.version != Some(u32::MAX))
        .then_some(number)
    }
}

/// A snapshot of local queue semantics. The queue retains its supplied order and paths.
pub struct MediaQueue {
    entries: Vec<Entry>,
    episodes: HashMap<Series, HashMap<u32, Vec<usize>>>,
}

impl MediaQueue {
    /// Build on a blocking worker so tokenization and folder hints stay off the UI thread.
    pub fn new(paths: impl IntoIterator<Item = PathBuf>) -> Self {
        let mut parser = MediaParser::with_capacities(128, 128, 128, 128);
        let mut entries = Vec::new();
        let mut episodes: HashMap<Series, HashMap<u32, Vec<usize>>> = HashMap::new();
        for path in paths {
            let parsed = path.to_str().map(|text| parser.parse_path_shared(text));
            let season = parsed
                .as_ref()
                .and_then(|parsed| effective_season(&mut parser, &path, parsed));
            let series = parsed
                .as_deref()
                .and_then(|parsed| Series::new(parsed, season));
            let entry = Entry {
                path,
                parsed,
                season,
            };
            if let (Some(series), Some(number)) = (series, entry.episode()) {
                episodes
                    .entry(series)
                    .or_default()
                    .entry(number)
                    .or_default()
                    .push(entries.len());
            }
            entries.push(entry);
        }
        Self { entries, episodes }
    }

    /// Find a single adjacent TV episode for correlation. Prefer the next episode and
    /// skip ambiguous release sets. The detector must still validate local file identity.
    pub fn section_neighbor(&self, current: usize) -> Option<&Path> {
        self.section_neighbor_if(current, |_| true)
    }

    /// Check candidate availability and physical identity before resolving release ambiguity.
    pub fn section_neighbor_if(
        &self,
        current: usize,
        mut eligible: impl FnMut(&Path) -> bool,
    ) -> Option<&Path> {
        let entry = self.entries.get(current)?;
        let number = entry.episode()?;
        let parsed = entry.parsed.as_deref()?;
        let series = Series::new(parsed, entry.season)?;
        self.neighbor_of(current, &series, parsed, number, &mut eligible)
    }

    /// Resolve the next eligible local TV episode after `current` together with
    /// the neighbor that foreground analysis will use for that episode.
    /// Hardlink aliases, specials, other seasons and ambiguous release sets are
    /// declined here and validated again by the host before decoding.
    pub fn prefetch_pair_if(
        &self,
        current: usize,
        mut eligible: impl FnMut(&Path) -> bool,
    ) -> Option<(&Path, &Path)> {
        let entry = self.entries.get(current)?;
        entry.episode()?;
        let parsed = entry.parsed.as_deref()?;
        let series = Series::new(parsed, entry.season)?;
        for index in (current + 1)..self.entries.len() {
            let target = &self.entries[index];
            let Some(target_number) = target.episode() else {
                continue;
            };
            let Some(target_parsed) = target.parsed.as_deref() else {
                continue;
            };
            if target.path == entry.path
                || Series::new(target_parsed, target.season).as_ref() != Some(&series)
                || !(series.season.is_some() || target.path.parent() == entry.path.parent())
                || !eligible(&target.path)
            {
                continue;
            }
            // An episode with several queued releases cannot be prefetched safely.
            if self
                .episodes
                .get(&series)
                .and_then(|episodes| episodes.get(&target_number))
                .is_some_and(|indices| {
                    indices
                        .iter()
                        .any(|&candidate| self.entries[candidate].path != target.path)
                })
            {
                return None;
            }
            let neighbor =
                self.neighbor_of(index, &series, target_parsed, target_number, &mut eligible)?;
            return Some((target.path.as_path(), neighbor));
        }
        None
    }

    fn neighbor_of(
        &self,
        current: usize,
        series: &Series,
        parsed: &MediaFileParse,
        number: u32,
        eligible: &mut impl FnMut(&Path) -> bool,
    ) -> Option<&Path> {
        let entry = self.entries.get(current)?;
        let episodes = self.episodes.get(series)?;
        [number.checked_add(1), number.checked_sub(1)]
            .into_iter()
            .flatten()
            .filter_map(|number| episodes.get(&number))
            .find_map(|indices| {
                let parent = entry.path.parent()?;
                let candidates: Vec<_> = indices
                    .iter()
                    .map(|&index| &self.entries[index])
                    .filter(|candidate| candidate.path != entry.path)
                    .filter(|candidate| {
                        series.season.is_some() || candidate.path.parent() == Some(parent)
                    })
                    .filter(|candidate| eligible(&candidate.path))
                    .collect();
                let mut all = candidates.iter().copied();
                let first = all.next()?;
                if all.all(|candidate| candidate.path == first.path) {
                    return Some(first.path.as_path());
                }
                // Group plus technical tags can prefer a release family, never a shared timeline.
                if parsed.groups.is_empty() {
                    return None;
                }
                let mut matching = candidates.into_iter().filter(|candidate| {
                    candidate.parsed.as_deref().is_some_and(|other| {
                        parsed.groups == other.groups
                            && parsed.source == other.source
                            && parsed.service == other.service
                            && parsed.resolution == other.resolution
                            && parsed.codec == other.codec
                    })
                });
                let best = matching.next()?;
                matching
                    .all(|candidate| candidate.path == best.path)
                    .then_some(best.path.as_path())
            })
    }
}

/// Parse labels with a queue-scoped cache on a blocking worker.
pub fn queue_labels(paths: &[PathBuf]) -> HashMap<PathBuf, String> {
    let mut parser = MediaParser::with_capacities(128, 128, 128, 128);
    paths
        .iter()
        .filter_map(|path| {
            let parsed = parser.parse_path_shared(path.to_str()?);
            let season = effective_season(&mut parser, path, &parsed);
            Some((path.clone(), format_title(&parsed, season)?))
        })
        .collect()
}

/// Scoped semantic check for candidates found by the host's filename-prefix scan.
pub struct SidecarMatcher<'a> {
    video: &'a Path,
    parser: MediaParser,
}

impl<'a> SidecarMatcher<'a> {
    pub fn new(video: &'a Path) -> Self {
        Self {
            video,
            parser: MediaParser::with_capacities(32, 32, 32, 32),
        }
    }

    pub fn matches(&mut self, track: &Path) -> bool {
        sidecar_matches_episode(self.video, track, &mut self.parser)
    }
}

/// Parser hints can veto a different episode in the existing filename-prefix scan.
/// Exact matches and uncertain/custom-format tracks keep the scanner's established behavior.
fn sidecar_matches_episode(video: &Path, track: &Path, parser: &mut MediaParser) -> bool {
    if video
        .file_stem()
        .zip(track.file_stem())
        .is_some_and(|(video, track)| {
            video.to_string_lossy().to_lowercase() == track.to_string_lossy().to_lowercase()
        })
    {
        return true;
    }
    let (Some(video), Some(track)) = (video.to_str(), track.to_str()) else {
        return true;
    };
    let video_parse = parser.parse_path_shared(video);
    let track_parse = parser.parse_path_shared(track);
    if track_parse.sidecar.is_none() {
        return true;
    }
    let same_title = norm_for_compare(&video_parse.title) == norm_for_compare(&track_parse.title);
    let known_conflict = |a: Option<u32>, b: Option<u32>| matches!((a, b), (Some(a), Some(b)) if a != b && a != u32::MAX && b != u32::MAX);
    let range = |parsed: &MediaFileParse| {
        parsed
            .episode
            .number_alt
            .filter(|&end| Some(end) != parsed.episode.number && end != u32::MAX)
    };
    !same_title
        || !(known_conflict(video_parse.season, track_parse.season)
            || known_conflict(video_parse.episode.number, track_parse.episode.number)
            || (video_parse.episode.number.is_some()
                && track_parse.episode.number.is_some()
                && range(&video_parse) != range(&track_parse))
            || (track_parse.special.is_some() && video_parse.special != track_parse.special))
}

fn effective_season(parser: &mut MediaParser, path: &Path, parsed: &MediaFileParse) -> Option<u32> {
    parsed.season.or_else(|| {
        let parent = path.parent()?.to_str()?;
        parser.directory_season(parent)
    })
}

fn format_title(parsed: &MediaFileParse, season: Option<u32>) -> Option<String> {
    let title = parsed.title.trim();
    if title.is_empty() {
        return None;
    }
    let mut label = title.to_owned();
    if let Some(arc) = &parsed.arc {
        label.push_str(&format!(": {arc}"));
    }
    if let Some(season) = season.filter(|&number| number != u32::MAX) {
        label.push_str(&format!(", Сезон {season}"));
    }
    if let Some(part) = parsed.part.filter(|&number| number != u32::MAX) {
        label.push_str(&format!(", Часть {part}"));
    }
    if let Some(special) = &parsed.special {
        label.push_str(&format!(", {special}"));
    } else if let Some(number) = parsed.episode.number.filter(|&number| number != u32::MAX) {
        if let Some(end) = parsed
            .episode
            .number_alt
            .filter(|&end| end != number && end != u32::MAX)
        {
            label.push_str(&format!(", Серии {number}–{end}"));
        } else {
            label.push_str(&format!(", Серия {number}"));
        }
    }
    if let Some(title) = &parsed.episode.title {
        label.push_str(&format!(": {title}"));
    }
    if let Some(version) = parsed.episode.version.filter(|&number| number != u32::MAX) {
        label.push_str(&format!(" (v{version})"));
    }
    let release = parsed
        .groups
        .iter()
        .cloned()
        .chain(parsed.resolution.iter().cloned())
        .chain(parsed.source.iter().cloned())
        .collect::<Vec<_>>()
        .join(" ");
    if !release.is_empty() {
        label.push_str(&format!(" [{release}]"));
    }
    Some(label)
}

#[cfg(test)]
mod tests {
    use super::{MediaQueue, SidecarMatcher, queue_labels};
    use std::path::{Path, PathBuf};

    fn files(names: &[&str]) -> Vec<PathBuf> {
        names
            .iter()
            .map(|name| Path::new("D:/Library").join(name))
            .collect()
    }

    #[test]
    fn finds_only_numbered_neighbors_in_the_matching_series_and_season() {
        let paths = files(&[
            "Show/[SubsPlease] Show S02E03.mkv",
            "Show/[SubsPlease] Show S01E04.mkv",
            "Show/[SubsPlease] Show S02E03v2.mkv",
            "Show/Show NCOP04.mkv",
            "Show/[SubsPlease] Show Other S02E04.mkv",
            "Show/[SubsPlease] Show S02E05.mkv",
            "Show/[SubsPlease] Show S02E03.mkv",
            "Show/[Erai-raws] Show S02E04.mkv",
            "Show/[SubsPlease] Show S02E04.mkv",
            "Show/[SubsPlease] Show S02E02.mkv",
            "Show/03-04. Show.mkv",
        ]);
        let queue = MediaQueue::new(paths.iter().cloned());
        assert_eq!(queue.section_neighbor(0), Some(paths[8].as_path()));
        assert_eq!(queue.section_neighbor(3), None);
        assert_eq!(queue.section_neighbor(10), None);
        let no_match = MediaQueue::new(paths[..7].iter().cloned());
        assert_eq!(no_match.section_neighbor(0), None);
    }

    #[test]
    fn declines_ambiguous_neighbors_and_uses_folder_season() {
        let paths = files(&[
            "Show/S02/03. The Journey.mkv",
            "Show/S01/04. The Journey.mkv",
            "Show/S02/02. The Journey.mkv",
            "Show/S02/[SubsPlease] Show S02E04.mkv",
            "Show/S02/[Erai-raws] Show S02E04.mkv",
        ]);
        let queue = MediaQueue::new(paths.iter().cloned());
        assert_eq!(queue.section_neighbor(0), Some(paths[2].as_path()));
        let labels = queue_labels(&paths);
        assert_eq!(labels[&paths[0]], "Show, Сезон 2, Серия 3: The Journey");
        assert_ne!(labels[&paths[3]], labels[&paths[4]]);
    }

    #[test]
    fn prefetches_the_next_queued_episode_with_its_foreground_neighbor() {
        let paths = files(&[
            "Show/Show S01E01.mkv",
            "Show/Show S01E02.mkv",
            "Show/Show S01E03.mkv",
        ]);
        let queue = MediaQueue::new(paths.iter().cloned());
        assert_eq!(
            queue.prefetch_pair_if(0, |_| true),
            Some((paths[1].as_path(), paths[2].as_path()))
        );
        // For the last episode the foreground neighbor is the previous episode.
        let queue = MediaQueue::new(paths[..2].iter().cloned());
        assert_eq!(
            queue.prefetch_pair_if(0, |_| true),
            Some((paths[1].as_path(), paths[0].as_path()))
        );
    }

    #[test]
    fn prefetch_skips_specials_other_seasons_and_ambiguous_releases() {
        let paths = files(&[
            "Show/Show S02E03.mkv",
            "Show/Show S02E04 Special.mkv",
            "Show/Show S02E04.mkv",
            "Show/Show S02E04 [SubsPlease].mkv",
            "Show/Show S03E01.mkv",
        ]);
        let queue = MediaQueue::new(paths.iter().cloned());
        // E04 has two releases, so prefetch declines instead of guessing.
        assert_eq!(queue.prefetch_pair_if(0, |_| true), None);
        let single = files(&[
            "Show/Show S01E03.mkv",
            "Show/Show NCOP04.mkv",
            "Show/Show S02E04.mkv",
        ]);
        let queue = MediaQueue::new(single.iter().cloned());
        assert_eq!(queue.prefetch_pair_if(0, |_| true), None);
    }

    #[test]
    fn filters_sidecars_for_a_different_episode_or_cut() {
        let paths = files(&[
            "Show/Show - 01.mkv",
            "Show/Subs/Show - 01.eng.ass",
            "Show/Show - 01.ass",
            "Show/Show - 01 - 02.ass",
            "Show/Show - 01-02.ass",
            "Show/Show - 01 NCOP.ass",
        ]);
        let mut matcher = SidecarMatcher::new(&paths[0]);
        assert!(matcher.matches(&paths[1]));
        assert!(matcher.matches(&paths[2]));
        for wrong in &paths[3..] {
            assert!(!matcher.matches(wrong), "{wrong:?}");
        }
    }
}
