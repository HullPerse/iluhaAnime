use super::identity;
use crate::player::opening_detect::{
    detect_native_sections, DetectedSection, NativeAudioSelection, NativeExternalAudio,
    NativeSectionAudio,
};
use iluha_native_player::media::MediaQueue;
use iluha_native_player::sections::{SectionFilterMode, SectionIdentity, SectionKind, SectionMode};
use iluha_player_ui::{PlaybackSection, SectionAnalysis, SectionAudio, SectionRequest};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;

static ANALYSIS: Semaphore = Semaphore::const_new(1);
static PREFETCH_LIMIT: Semaphore = Semaphore::const_new(1);
static FOREGROUND: AtomicUsize = AtomicUsize::new(0);
static PREFETCH: OnceLock<Mutex<Option<(u64, CancellationToken)>>> = OnceLock::new();
static NEXT_PREFETCH: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, PartialEq, Eq)]
struct LocalCut {
    path: PathBuf,
    id: identity::FileId,
    stamp: String,
}

impl LocalCut {
    fn open(path: &Path) -> Option<Self> {
        let path = path.canonicalize().ok()?;
        if !std::fs::metadata(&path).ok()?.is_file() {
            return None;
        }
        let (id, stamp) = identity::stamped_file(&path)?;
        Some(Self { path, id, stamp })
    }

    fn unchanged(&self) -> bool {
        Self::open(&self.path).as_ref() == Some(self)
    }
}

struct ForegroundPair {
    source: LocalCut,
    neighbor: LocalCut,
    external: Option<LocalCut>,
}

struct ForegroundOutcome {
    sections: Vec<PlaybackSection>,
    prefetch: Option<PrefetchSeed>,
}

struct PrefetchSeed {
    files: Vec<PathBuf>,
    current: usize,
    language: String,
    title: String,
}

struct PrefetchPair {
    target: LocalCut,
    neighbor: LocalCut,
    language: String,
    title: String,
}

struct ForegroundGuard;

impl ForegroundGuard {
    fn enter() -> Self {
        FOREGROUND.fetch_add(1, Ordering::SeqCst);
        cancel_prefetch();
        Self
    }
}

impl Drop for ForegroundGuard {
    fn drop(&mut self) {
        FOREGROUND.fetch_sub(1, Ordering::SeqCst);
    }
}

fn foreground_active() -> bool {
    FOREGROUND.load(Ordering::SeqCst) != 0
}

fn cancel_prefetch() {
    if let Some(prefetch) = PREFETCH.get() {
        let mut current = crate::sync_utils::lock_or_recover(prefetch, "section prefetch task");
        if let Some((_, token)) = current.take() {
            token.cancel();
        }
    }
}

fn unregister_prefetch(id: u64) {
    if let Some(prefetch) = PREFETCH.get() {
        let mut current = crate::sync_utils::lock_or_recover(prefetch, "section prefetch task");
        if current
            .as_ref()
            .is_some_and(|(current_id, _)| *current_id == id)
        {
            current.take();
        }
    }
}

fn resolve_foreground(
    request: SectionRequest,
    playing_stamp: &str,
    cancel: &CancellationToken,
) -> Option<ForegroundPair> {
    let source = LocalCut::open(request.files.get(request.current)?)?;
    if source.stamp != playing_stamp || cancel.is_cancelled() {
        return None;
    }
    let external = match &request.audio {
        SectionAudio::External { path, .. } => {
            if !(-300_000..=300_000).contains(&request.delay_millis) {
                return None;
            }
            let cut = LocalCut::open(path)?;
            if cut.id == source.id {
                return None;
            }
            Some(cut)
        }
        SectionAudio::Embedded { .. } => None,
    };
    let queue = MediaQueue::new(
        request
            .files
            .into_iter()
            .take_while(|_| !cancel.is_cancelled()),
    );
    let neighbor = queue.section_neighbor_if(request.current, |path| {
        if cancel.is_cancelled() {
            return false;
        }
        LocalCut::open(path).is_some_and(|candidate| {
            candidate.id != source.id
                && external
                    .as_ref()
                    .is_none_or(|external| candidate.id != external.id)
        })
    })?;
    let neighbor = LocalCut::open(neighbor)?;
    (source.id != neighbor.id
        && external
            .as_ref()
            .is_none_or(|external| external.id != neighbor.id)
        && !cancel.is_cancelled())
    .then_some(ForegroundPair {
        source,
        neighbor,
        external,
    })
}

fn selection_for(audio: &SectionAudio) -> NativeAudioSelection {
    match audio {
        SectionAudio::Embedded {
            stream_index,
            language,
            title,
        } => NativeAudioSelection::Stream {
            index: Some(*stream_index),
            language: (!language.is_empty()).then(|| language.clone()),
            title: (!title.is_empty()).then(|| title.clone()),
        },
        SectionAudio::External {
            stream_index,
            language,
            title,
            ..
        } => NativeAudioSelection::Stream {
            index: *stream_index,
            language: (!language.is_empty()).then(|| language.clone()),
            title: (!title.is_empty()).then(|| title.clone()),
        },
    }
}

fn markers(sections: Vec<DetectedSection>) -> Vec<PlaybackSection> {
    sections
        .into_iter()
        .filter_map(|section| {
            SectionKind::from_label(&section.kind).map(|kind| PlaybackSection {
                kind,
                start: section.start,
                end: section.end,
                confidence: section.confidence,
            })
        })
        .collect()
}

async fn detect(
    app: &tauri::AppHandle,
    request: SectionRequest,
    stamp: String,
    cancel: CancellationToken,
) -> Result<ForegroundOutcome, String> {
    let _foreground = ForegroundGuard::enter();
    // Coalesce quick audio changes and keep replacement jobs behind running cleanup.
    tokio::select! {
        () = cancel.cancelled() => return Ok(ForegroundOutcome { sections: Vec::new(), prefetch: None }),
        () = tokio::time::sleep(Duration::from_millis(200)) => {}
    }
    let _permit = tokio::select! {
        () = cancel.cancelled() => return Ok(ForegroundOutcome { sections: Vec::new(), prefetch: None }),
        result = ANALYSIS.acquire() => result.map_err(|error| error.to_string())?,
    };
    let audio = request.audio.clone();
    let delay_millis = request.delay_millis;
    let prefetch_seed = match &audio {
        SectionAudio::Embedded {
            language, title, ..
        } if !language.is_empty() || !title.is_empty() => Some((language.clone(), title.clone())),
        _ => None,
    };
    let files = request.files.clone();
    let current = request.current;
    let lookup_cancel = cancel.clone();
    let pair =
        tokio::task::spawn_blocking(move || resolve_foreground(request, &stamp, &lookup_cancel))
            .await
            .map_err(|error| error.to_string())?;
    let Some(pair) = pair else {
        return Ok(ForegroundOutcome {
            sections: Vec::new(),
            prefetch: None,
        });
    };
    let pair = Arc::new(pair);
    let source = pair.source.clone();
    let neighbor = pair.neighbor.clone();
    let external_cut = pair.external.clone();
    let verified = Arc::clone(&pair);
    let still_current = Arc::new(move || {
        verified.source.unchanged()
            && verified.neighbor.unchanged()
            && verified.external.as_ref().is_none_or(LocalCut::unchanged)
    });
    let cut_key = match &external_cut {
        Some(external) => format!("{}:{}:{}", source.stamp, neighbor.stamp, external.stamp),
        None => format!("{}:{}", source.stamp, neighbor.stamp),
    };
    let audio_probe = NativeSectionAudio {
        selection: selection_for(&audio),
        external: external_cut.map(|external| NativeExternalAudio {
            path: external.path.to_string_lossy().into_owned(),
            video_path: source.path.to_string_lossy().into_owned(),
            delay_millis,
        }),
        cut_key,
        still_current: still_current.clone(),
    };
    let audio_path = match &audio_probe.external {
        Some(external) => external.path.clone(),
        None => source.path.to_string_lossy().into_owned(),
    };
    let neighbor_path = neighbor.path.to_string_lossy().into_owned();
    tracing::debug!(stream = ?audio, "native section analysis started");
    let results = detect_native_sections(
        app,
        &audio_path,
        &neighbor_path,
        audio_probe,
        cancel.clone(),
    )
    .await?;
    if cancel.is_cancelled()
        || !tokio::task::spawn_blocking(move || still_current())
            .await
            .unwrap_or(false)
    {
        return Ok(ForegroundOutcome {
            sections: Vec::new(),
            prefetch: None,
        });
    }
    let prefetch = prefetch_seed.map(|(language, title)| PrefetchSeed {
        files,
        current,
        language,
        title,
    });
    Ok(ForegroundOutcome {
        sections: markers(results),
        prefetch,
    })
}

fn resolve_prefetch_pair(seed: PrefetchSeed, cancel: &CancellationToken) -> Option<PrefetchPair> {
    let current = LocalCut::open(seed.files.get(seed.current)?)?;
    let queue = MediaQueue::new(
        seed.files
            .into_iter()
            .take_while(|_| !cancel.is_cancelled()),
    );
    let (target, neighbor) = queue.prefetch_pair_if(seed.current, |path| {
        !cancel.is_cancelled() && LocalCut::open(path).is_some()
    })?;
    let target = LocalCut::open(target)?;
    let neighbor = LocalCut::open(neighbor)?;
    if target.id == current.id || target.id == neighbor.id || cancel.is_cancelled() {
        return None;
    }
    Some(PrefetchPair {
        target,
        neighbor,
        language: seed.language,
        title: seed.title,
    })
}

async fn run_prefetch(
    app: tauri::AppHandle,
    seed: PrefetchSeed,
    token: CancellationToken,
    id: u64,
) {
    let started = Instant::now();
    let result: Result<(), String> = async {
        let _permit = tokio::select! {
            () = token.cancelled() => return Ok(()),
            result = PREFETCH_LIMIT.acquire() => result.map_err(|error| error.to_string())?,
        };
        if foreground_active() || token.is_cancelled() {
            return Ok(());
        }
        let lookup_cancel = token.clone();
        let pair = tokio::task::spawn_blocking(move || resolve_prefetch_pair(seed, &lookup_cancel))
            .await
            .map_err(|error| error.to_string())?;
        let Some(pair) = pair else {
            tracing::debug!("native section prefetch skipped: no eligible pair");
            return Ok(());
        };
        if foreground_active() || token.is_cancelled() {
            return Ok(());
        }
        let target = pair.target.clone();
        let neighbor = pair.neighbor.clone();
        let still_current = Arc::new(move || target.unchanged() && neighbor.unchanged());
        let audio = NativeSectionAudio {
            selection: NativeAudioSelection::Identity {
                language: (!pair.language.is_empty()).then_some(pair.language),
                title: (!pair.title.is_empty()).then_some(pair.title),
            },
            external: None,
            cut_key: format!("{}:{}", pair.target.stamp, pair.neighbor.stamp),
            still_current,
        };
        let target_path = pair.target.path.to_string_lossy().into_owned();
        let neighbor_path = pair.neighbor.path.to_string_lossy().into_owned();
        let sections =
            detect_native_sections(&app, &target_path, &neighbor_path, audio, token.clone())
                .await?;
        tracing::debug!(
            count = sections.len(),
            elapsed_ms = started.elapsed().as_millis(),
            "native section prefetch finished"
        );
        Ok(())
    }
    .await;
    if let Err(error) = result {
        if !token.is_cancelled() {
            tracing::debug!("native section prefetch unavailable: {error}");
        }
    }
    unregister_prefetch(id);
}

fn schedule_prefetch(app: tauri::AppHandle, seed: PrefetchSeed, token: CancellationToken) {
    if foreground_active() || token.is_cancelled() {
        return;
    }
    let id = NEXT_PREFETCH.fetch_add(1, Ordering::Relaxed);
    let prefetch = PREFETCH.get_or_init(|| Mutex::new(None));
    {
        let mut current = crate::sync_utils::lock_or_recover(prefetch, "section prefetch task");
        if let Some((_, previous)) = current.take() {
            previous.cancel();
        }
        *current = Some((id, token.clone()));
    }
    tauri::async_runtime::spawn(run_prefetch(app, seed, token, id));
}

pub(super) fn analysis(
    app: tauri::AppHandle,
    stamp: String,
    episode_key: Option<String>,
    timeline_key: Option<String>,
    mode: SectionMode,
    filter: SectionFilterMode,
) -> SectionAnalysis {
    let identity = SectionIdentity::new(
        episode_key,
        Some(timeline_key.unwrap_or_else(|| stamp.clone())),
    );
    SectionAnalysis {
        mode,
        filter,
        identity,
        provider: Vec::new(),
        detect: Arc::new(move |request, cancel| {
            let (sender, receiver) = iluha_player_ui::section_updates();
            let app = app.clone();
            let stamp = stamp.clone();
            tauri::async_runtime::spawn(async move {
                match detect(&app, request, stamp, cancel.clone()).await {
                    Ok(outcome) if !cancel.is_cancelled() => {
                        let sections = outcome.sections;
                        tracing::debug!(count = sections.len(), "native section analysis finished");
                        let _ = sender.try_send(sections);
                        if let Some(seed) = outcome.prefetch {
                            schedule_prefetch(app, seed, cancel.child_token());
                        }
                    }
                    _ if cancel.is_cancelled() => {
                        tracing::debug!("native section analysis cancelled");
                    }
                    Err(error) if !cancel.is_cancelled() => {
                        tracing::debug!("native section analysis unavailable: {error}");
                    }
                    _ => {}
                }
            });
            receiver
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_file(name: &str, contents: &[u8]) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "iluha-sections-test-{}-{}",
            std::process::id(),
            name
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let path = dir.join("media.bin");
        std::fs::write(&path, contents).expect("write temp file");
        path
    }

    #[test]
    fn hardlink_alias_keeps_identity_and_rename_invalidates_the_cut() {
        let path = temp_file("hardlink", b"cut-v1");
        let alias = path.with_file_name("alias.bin");
        std::fs::hard_link(&path, &alias).expect("hardlink");
        let cut = LocalCut::open(&path).expect("cut");
        let alias_cut = LocalCut::open(&alias).expect("alias cut");
        assert_eq!(cut.id, alias_cut.id);
        assert_ne!(cut.path, alias_cut.path);
        assert_eq!(cut.stamp, alias_cut.stamp);
        assert!(cut.unchanged());

        let renamed = path.with_file_name("renamed.bin");
        std::fs::rename(&path, &renamed).expect("rename");
        assert!(!cut.unchanged(), "stale path must not match after rename");
        let renamed_cut = LocalCut::open(&renamed).expect("renamed cut");
        assert_eq!(cut.id, renamed_cut.id);
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn modifying_or_replacing_a_file_changes_the_cut_stamp() {
        let path = temp_file("modified", b"cut-v1");
        let cut = LocalCut::open(&path).expect("cut");
        std::fs::write(&path, b"cut-v2-longer").expect("rewrite");
        let modified = LocalCut::open(&path).expect("modified cut");
        assert_eq!(cut.id, modified.id);
        assert_ne!(cut.stamp, modified.stamp);
        assert!(!cut.unchanged());
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn different_files_have_different_physical_identities() {
        let first = temp_file("first", b"one");
        let second_dir =
            std::env::temp_dir().join(format!("iluha-sections-test-{}-second", std::process::id()));
        let _ = std::fs::remove_dir_all(&second_dir);
        std::fs::create_dir_all(&second_dir).expect("temp dir");
        let second = second_dir.join("media.bin");
        std::fs::write(&second, b"one").expect("write second");
        let first_cut = LocalCut::open(&first).expect("first cut");
        let second_cut = LocalCut::open(&second).expect("second cut");
        assert_ne!(first_cut.id, second_cut.id);
        let _ = std::fs::remove_dir_all(first.parent().unwrap());
        let _ = std::fs::remove_dir_all(second_dir);
    }

    fn episode_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "iluha-sections-request-{}-{name}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        dir
    }

    fn embedded_request(files: Vec<PathBuf>, current: usize, delay_millis: i64) -> SectionRequest {
        SectionRequest {
            files,
            current,
            audio: SectionAudio::Embedded {
                stream_index: 1,
                language: "jpn".into(),
                title: "Main".into(),
            },
            delay_millis,
        }
    }

    #[test]
    fn foreground_resolution_rejects_hardlink_alias_and_changed_stamp() {
        let dir = episode_dir("foreground");
        let first = dir.join("Show S01E01.mkv");
        let second = dir.join("Show S01E02.mkv");
        std::fs::write(&first, b"episode one").expect("first");
        std::fs::write(&second, b"episode two").expect("second");
        let source = LocalCut::open(&first).expect("source cut");
        let request = embedded_request(vec![first.clone(), second.clone()], 0, 0);
        let cancel = CancellationToken::new();
        let pair = resolve_foreground(request, &source.stamp, &cancel).expect("pair");
        assert_eq!(pair.source.id, source.id);
        assert_ne!(pair.neighbor.id, source.id);
        assert!(pair.neighbor.unchanged());

        // A new cut at the same path invalidates the playing stamp.
        std::fs::write(&first, b"episode one changed").expect("replace first");
        let request = embedded_request(vec![first.clone(), second.clone()], 0, 0);
        assert!(resolve_foreground(request, &source.stamp, &cancel).is_none());

        // A hard link named as the next episode is not a distinct neighbor.
        let alias = dir.join("Show S01E02.mkv");
        std::fs::remove_file(&alias).expect("remove second");
        std::fs::hard_link(&first, &alias).expect("hardlink alias");
        let fresh = LocalCut::open(&first).expect("fresh cut");
        let request = embedded_request(vec![first, alias], 0, 0);
        assert!(resolve_foreground(request, &fresh.stamp, &cancel).is_none());

        // Cancel while resolving rejects the stale lookup.
        let cancelled = CancellationToken::new();
        cancelled.cancel();
        let request = embedded_request(vec![dir.join("Show S01E01.mkv")], 0, 0);
        assert!(resolve_foreground(request, &fresh.stamp, &cancelled).is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn foreground_resolution_rejects_external_alias_and_out_of_range_delay() {
        let dir = episode_dir("external");
        let first = dir.join("Show S01E01.mkv");
        let second = dir.join("Show S01E02.mkv");
        let audio = dir.join("Show S01E01.rus.flac");
        std::fs::write(&first, b"episode one").expect("first");
        std::fs::write(&second, b"episode two").expect("second");
        std::fs::write(&audio, b"audio").expect("audio");
        let source = LocalCut::open(&first).expect("source cut");
        let cancel = CancellationToken::new();
        let external_request = |path: PathBuf, delay_millis| SectionRequest {
            files: vec![first.clone(), second.clone()],
            current: 0,
            audio: SectionAudio::External {
                path,
                stream_index: Some(0),
                language: "rus".into(),
                title: String::new(),
            },
            delay_millis,
        };
        let pair = resolve_foreground(external_request(audio.clone(), 250), &source.stamp, &cancel)
            .expect("external pair");
        assert!(pair.external.is_some());
        assert!(
            resolve_foreground(external_request(first.clone(), 0), &source.stamp, &cancel)
                .is_none()
        );
        assert!(
            resolve_foreground(external_request(audio, 300_001), &source.stamp, &cancel).is_none()
        );
        assert!(resolve_foreground(
            external_request(dir.join("missing.flac"), 0),
            &source.stamp,
            &cancel
        )
        .is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn foreground_priority_cancels_an_active_prefetch() {
        let token = CancellationToken::new();
        let id = NEXT_PREFETCH.fetch_add(1, Ordering::Relaxed);
        let prefetch = PREFETCH.get_or_init(|| Mutex::new(None));
        *crate::sync_utils::lock_or_recover(prefetch, "section prefetch task") =
            Some((id, token.clone()));
        let guard = ForegroundGuard::enter();
        assert!(token.is_cancelled());
        assert!(foreground_active());
        drop(guard);
        assert!(!foreground_active());
        unregister_prefetch(id);
    }
}
