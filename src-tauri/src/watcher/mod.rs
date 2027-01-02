//! Library folder watcher.
//!
//! Watches every saved player folder recursively and emits a single
//! `folder-content-changed` event per aggregation window. The payload carries
//! the changed paths together with their watched root and the change kind, so
//! consumers can react to the exact entries instead of rescanning whole trees.
//!
//! Raw `notify` is used on purpose: `notify-debouncer-mini` collapses every
//! event to a kindless "any" notification, which would drop create/remove
//! information. Aggregation happens here instead.

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio_util::sync::CancellationToken;

/// Bounds for the caller-supplied aggregation window.
const MIN_WINDOW_MS: u64 = 100;
const MAX_WINDOW_MS: u64 = 10_000;
const DEFAULT_WINDOW_MS: u64 = 1500;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ChangeKind {
    Created,
    Removed,
    Modified,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangedPath {
    pub path: String,
    pub root: String,
    pub kind: ChangeKind,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderContentChanged {
    /// Watched roots that saw at least one change; kept for consumers that
    /// still rescan a whole root.
    pub roots: Vec<String>,
    pub changes: Vec<ChangedPath>,
}

type Pending = Arc<Mutex<HashMap<PathBuf, ChangeKind>>>;

/// Paths dropped before aggregation: exact payload files that are still
/// downloading, and directories of their output roots. File writes are matched
/// exactly so an unrelated file in a shared library root still reaches the UI.
#[derive(Clone, Default)]
struct IgnoredPaths {
    roots: Vec<PathBuf>,
    files: HashSet<String>,
}

pub struct FolderWatcher {
    watcher: Option<RecommendedWatcher>,
    cancel: CancellationToken,
    ignored: Arc<RwLock<IgnoredPaths>>,
    saved_roots: HashSet<String>,
}

impl FolderWatcher {
    #[must_use]
    pub fn new() -> Self {
        Self {
            watcher: None,
            cancel: CancellationToken::new(),
            ignored: Arc::new(RwLock::new(IgnoredPaths::default())),
            saved_roots: HashSet::new(),
        }
    }

    /// Active torrents write pieces into the library. Their exact payload files
    /// and the directories of their output roots are dropped before
    /// aggregation, so piece writes no longer trigger full folder rescans.
    pub fn set_ignored_paths(&self, roots: Vec<String>, files: Vec<String>) {
        let mut ignored =
            crate::sync_utils::write_or_recover(&self.ignored, "watcher ignored paths");
        *ignored = IgnoredPaths {
            roots: roots.into_iter().map(PathBuf::from).collect(),
            files: files
                .iter()
                .map(|file| normalize_key(Path::new(file)))
                .collect(),
        };
    }

    #[cfg(test)]
    fn ignored_snapshot(&self) -> (Vec<PathBuf>, HashSet<String>) {
        let ignored = crate::sync_utils::read_or_recover(&self.ignored, "watcher ignored paths");
        (ignored.roots.clone(), ignored.files.clone())
    }

    /// Starts watching `folders`. `window_ms` is the aggregation window; a
    /// missing or out-of-range value falls back to [`DEFAULT_WINDOW_MS`].
    pub fn start(
        &mut self,
        app_handle: AppHandle,
        folders: Vec<String>,
        window_ms: Option<u64>,
    ) -> Result<(), String> {
        self.stop();
        let roots: Vec<PathBuf> = folders.into_iter().map(PathBuf::from).collect();
        if roots.is_empty() {
            return Ok(());
        }
        let window = Duration::from_millis(
            window_ms
                .unwrap_or(DEFAULT_WINDOW_MS)
                .clamp(MIN_WINDOW_MS, MAX_WINDOW_MS),
        );

        let cancel = CancellationToken::new();
        self.cancel = cancel.clone();

        let pending: Pending = Arc::new(Mutex::new(HashMap::new()));
        let pending_cb = Arc::clone(&pending);
        let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
            let Ok(event) = res else { return };
            let Some(kind) = classify(event.kind) else {
                return;
            };
            let Ok(mut map) = pending_cb.lock() else {
                return;
            };
            for path in event.paths {
                map.entry(path)
                    .and_modify(|current| *current = merge(*current, kind))
                    .or_insert(kind);
            }
        })
        .map_err(|error| format!("create watcher: {error}"))?;

        let mut watched_any = false;
        let mut last_error = None;
        for root in &roots {
            match watcher.watch(root, RecursiveMode::Recursive) {
                Ok(()) => watched_any = true,
                Err(error) => {
                    tracing::warn!("folder watcher: skipping {}: {error}", root.display());
                    last_error = Some(format!("watch {}: {error}", root.display()));
                }
            }
        }
        if !watched_any {
            return Err(last_error.unwrap_or_else(|| "no folders to watch".to_string()));
        }

        let roots = Arc::new(roots);
        let ignored_state = Arc::clone(&self.ignored);
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    () = tokio::time::sleep(window) => {}
                    () = cancel.cancelled() => break,
                }
                let drained: Vec<(PathBuf, ChangeKind)> = {
                    let Ok(mut map) = pending.lock() else { break };
                    map.drain().collect()
                };
                if drained.is_empty() {
                    continue;
                }
                let ignored =
                    crate::sync_utils::read_or_recover(&ignored_state, "watcher ignored paths")
                        .clone();
                let mut seen_roots = HashSet::with_capacity(8);
                let mut roots_hit = Vec::with_capacity(8);
                let mut changes = Vec::with_capacity(16);
                for (path, kind) in drained {
                    if is_ignored(&path, &ignored) {
                        continue;
                    }
                    let Some(root) = roots.iter().find(|root| path.starts_with(root)) else {
                        continue;
                    };
                    let root = root.to_string_lossy().to_string();
                    if seen_roots.insert(root.clone()) {
                        roots_hit.push(root.clone());
                    }
                    changes.push(ChangedPath {
                        path: path.to_string_lossy().to_string(),
                        root,
                        kind,
                    });
                }
                if !changes.is_empty() {
                    let _ = app_handle.emit(
                        "folder-content-changed",
                        FolderContentChanged {
                            roots: roots_hit,
                            changes,
                        },
                    );
                }
            }
        });

        self.watcher = Some(watcher);
        Ok(())
    }

    pub fn stop(&mut self) {
        self.cancel.cancel();
        self.watcher.take();
        self.saved_roots.clear();
    }

    pub(crate) fn set_saved_roots(&mut self, roots: Vec<String>) {
        self.saved_roots = roots
            .iter()
            .map(|root| normalize_key(Path::new(root)))
            .collect();
    }

    pub(crate) fn has_saved_root(&self, root: &str) -> bool {
        self.saved_roots.contains(&normalize_key(Path::new(root)))
    }
}

impl Default for FolderWatcher {
    fn default() -> Self {
        Self::new()
    }
}

impl Drop for FolderWatcher {
    fn drop(&mut self) {
        self.stop();
    }
}

const fn classify(kind: EventKind) -> Option<ChangeKind> {
    match kind {
        EventKind::Create(_) => Some(ChangeKind::Created),
        EventKind::Remove(_) => Some(ChangeKind::Removed),
        EventKind::Modify(_) => Some(ChangeKind::Modified),
        EventKind::Access(_) | EventKind::Other | EventKind::Any => None,
    }
}

/// Windows paths compare case-insensitively and `Path::starts_with` compares
/// whole components, so a sibling `Anime 2` never matches `Anime`.
fn is_ignored(path: &Path, ignored: &IgnoredPaths) -> bool {
    if ignored.files.contains(&normalize_key(path)) {
        return true;
    }
    // Only directories fall back to the output root. A file that is not one of
    // the active payloads may belong to another download or to the user.
    if !path.is_dir() {
        return false;
    }
    ignored.roots.iter().any(|root| path_under(path, root))
}

pub fn normalize_key(path: &Path) -> String {
    #[cfg(windows)]
    {
        path.to_string_lossy().replace('/', "\\").to_lowercase()
    }
    #[cfg(not(windows))]
    {
        path.to_string_lossy().into_owned()
    }
}

fn path_under(path: &Path, root: &Path) -> bool {
    if cfg!(windows) {
        let path = path.to_string_lossy().to_lowercase();
        let root = root.to_string_lossy().to_lowercase();
        if !path.starts_with(&root) {
            return false;
        }
        let rest = &path[root.len()..];
        rest.is_empty() || rest.starts_with('/') || rest.starts_with('\\')
    } else {
        path.starts_with(root)
    }
}

/// A path can see several events inside one window; the strongest signal wins.
/// Removal beats everything, then creation, then a plain modification.
const fn merge(current: ChangeKind, next: ChangeKind) -> ChangeKind {
    match (current, next) {
        (_, ChangeKind::Removed) | (ChangeKind::Removed, _) => ChangeKind::Removed,
        (ChangeKind::Created, _) | (_, ChangeKind::Created) => ChangeKind::Created,
        _ => ChangeKind::Modified,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[tokio::test]
    async fn sidecar_scan_tracks_nested_files_and_deletions() {
        let root = std::env::temp_dir().join(format!("iluha-u4-sidecar-{}", std::process::id()));
        std::fs::create_dir_all(root.join("Subs")).unwrap();
        let video = root.join("episode.mkv");
        std::fs::write(&video, b"video").unwrap();
        std::fs::write(root.join("episode.ass"), b"subtitle").unwrap();
        std::fs::write(root.join("Subs/episode.en.srt"), b"subtitle").unwrap();
        std::fs::write(root.join("other.ass"), b"unrelated").unwrap();
        let path = video.to_string_lossy().into_owned();
        let scan = |nested| {
            crate::scan_sidecar_tracks(
                path.clone(),
                vec![],
                vec!["ass".into(), "srt".into()],
                nested,
            )
        };
        assert_eq!(scan(false).await.unwrap().len(), 1);
        assert_eq!(scan(true).await.unwrap().len(), 2);
        std::fs::remove_file(root.join("episode.ass")).unwrap();
        let remaining = scan(true).await.unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].name, "episode.en.srt");
        std::fs::remove_file(video).unwrap();
        assert!(scan(true).await.is_err());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn native_watcher_reports_library_changes_and_stops() {
        use std::sync::mpsc;
        use std::time::Instant;

        let root = std::env::temp_dir().join(format!("iluha-u4-watch-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        let (tx, rx) = mpsc::channel();
        let mut watcher = notify::recommended_watcher(move |event| {
            let _ = tx.send(event);
        })
        .unwrap();
        watcher.watch(&root, RecursiveMode::Recursive).unwrap();
        let wait_for = |path: &Path, expected: ChangeKind| {
            let deadline = Instant::now() + Duration::from_secs(5);
            loop {
                let event = rx
                    .recv_timeout(deadline.saturating_duration_since(Instant::now()))
                    .expect("native event before deadline")
                    .expect("native watcher error");
                if classify(event.kind) == Some(expected) && event.paths.iter().any(|p| p == path) {
                    break;
                }
            }
        };
        let video = root.join("episode.mkv.part");
        std::fs::write(&video, b"fixture").unwrap();
        wait_for(&video, ChangeKind::Created);
        let completed = root.join("episode.mkv");
        std::fs::rename(&video, &completed).unwrap();
        wait_for(&completed, ChangeKind::Modified);
        let sidecar = root.join("episode.ass");
        std::fs::write(&sidecar, b"subtitle").unwrap();
        wait_for(&sidecar, ChangeKind::Created);
        std::fs::remove_file(&sidecar).unwrap();
        wait_for(&sidecar, ChangeKind::Removed);
        watcher.unwatch(&root).unwrap();
        while rx.try_recv().is_ok() {}
        std::fs::write(root.join("after-stop.mkv"), b"ignored").unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(300)).is_err());
        drop(watcher);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn classify_maps_create_remove_and_modify() {
        use notify::event::{CreateKind, ModifyKind, RemoveKind};
        assert_eq!(
            classify(EventKind::Create(CreateKind::File)),
            Some(ChangeKind::Created)
        );
        assert_eq!(
            classify(EventKind::Remove(RemoveKind::File)),
            Some(ChangeKind::Removed)
        );
        assert_eq!(
            classify(EventKind::Modify(ModifyKind::Data(
                notify::event::DataChange::Any
            ))),
            Some(ChangeKind::Modified)
        );
    }

    #[test]
    fn classify_drops_access_and_other() {
        use notify::event::{AccessKind, AccessMode};
        assert_eq!(classify(EventKind::Access(AccessKind::Read)), None);
        assert_eq!(
            classify(EventKind::Access(AccessKind::Close(AccessMode::Write))),
            None
        );
        assert_eq!(classify(EventKind::Other), None);
        assert_eq!(classify(EventKind::Any), None);
    }

    #[test]
    fn merge_prefers_removed_then_created() {
        assert_eq!(
            merge(ChangeKind::Modified, ChangeKind::Created),
            ChangeKind::Created
        );
        assert_eq!(
            merge(ChangeKind::Created, ChangeKind::Modified),
            ChangeKind::Created
        );
        assert_eq!(
            merge(ChangeKind::Created, ChangeKind::Removed),
            ChangeKind::Removed
        );
        assert_eq!(
            merge(ChangeKind::Removed, ChangeKind::Created),
            ChangeKind::Removed
        );
        assert_eq!(
            merge(ChangeKind::Modified, ChangeKind::Modified),
            ChangeKind::Modified
        );
    }

    #[test]
    fn path_belongs_to_a_root() {
        let root = Path::new("C:/Anime");
        assert!(PathBuf::from("C:/Anime/ep01.mkv").starts_with(root));
        assert!(!PathBuf::from("C:/Other/ep01.mkv").starts_with(root));
    }

    #[test]
    fn ignored_paths_drop_active_payloads_and_keep_unrelated_files() {
        let dir = std::env::temp_dir().join(format!("iluha-watch-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let root = dir.join("Show S01");
        std::fs::create_dir_all(root.join("sub")).expect("create root");
        std::fs::create_dir_all(dir.join("Show S01 extras")).expect("create sibling");
        let active = root.join("ep01.mkv");
        std::fs::write(&active, b"piece").expect("create payload");

        let ignored = IgnoredPaths {
            roots: vec![root.clone()],
            files: HashSet::from([normalize_key(&active)]),
        };
        assert!(is_ignored(&active, &ignored));
        assert!(is_ignored(&root, &ignored));
        assert!(is_ignored(&root.join("sub"), &ignored));
        assert!(
            is_ignored(&root.join("EP01.MKV"), &ignored),
            "Windows paths are case-insensitive"
        );
        assert!(
            !is_ignored(&root.join("other.mkv"), &ignored),
            "an unrelated file in a shared library root has to pass"
        );
        assert!(
            !is_ignored(&dir.join("Show S01 extras/x.mkv"), &ignored),
            "a sibling folder with a similar name never matches"
        );
        assert!(!is_ignored(&dir.join("Show S01.mkv"), &ignored));
        assert!(!is_ignored(&active, &IgnoredPaths::default()));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn setting_ignored_paths_replaces_the_previous_set() {
        let watcher = FolderWatcher::new();
        watcher.set_ignored_paths(
            vec!["D:/Anime/A".to_string()],
            vec!["D:/Anime/A/ep.mkv".to_string()],
        );
        let (roots, files) = watcher.ignored_snapshot();
        assert_eq!(roots, vec![PathBuf::from("D:/Anime/A")]);
        assert!(files.contains(&normalize_key(Path::new("d:/anime/a/EP.MKV"))));

        watcher.set_ignored_paths(Vec::new(), Vec::new());
        let (roots, files) = watcher.ignored_snapshot();
        assert_eq!(roots.len(), 0);
        assert_eq!(files.len(), 0);
    }
}
