use super::identity::{directory_id, queue_file_id, FileId};
use super::torrent_queue::{regular_path, same_path, TorrentUpdate, TORRENTS_UPDATE};
use crate::file_index::file_entry_at;
use crate::torrent::types::{TorrentPayloadMoved, PAYLOAD_MOVED_EVENT};
use crate::watcher::{normalize_key, ChangedPath, FolderContentChanged};
use iluha_player_ui::{QueueChange, QueueUpdates};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, EventId, Listener};

struct Media {
    path: PathBuf,
    id: Option<FileId>,
}

type Snapshot = HashMap<String, Media>;

pub(super) struct FolderQueueWatch {
    app: AppHandle,
    listeners: [EventId; 3],
    worker: tauri::async_runtime::JoinHandle<()>,
}

impl Drop for FolderQueueWatch {
    fn drop(&mut self) {
        for id in self.listeners {
            self.app.unlisten(id);
        }
        self.worker.abort();
    }
}

#[derive(Default)]
struct ScanRequest {
    dirty: HashSet<String>,
    candidates: HashSet<PathBuf>,
    ancestors: HashSet<PathBuf>,
}

impl ScanRequest {
    fn is_empty(&self) -> bool {
        self.dirty.is_empty() && self.ancestors.is_empty()
    }
}

fn watched_extension(path: &Path, extensions: &[String]) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| {
            extensions
                .iter()
                .any(|known| ext.eq_ignore_ascii_case(known))
        })
}

fn is_same_or_ancestor(folder_key: &str, change_key: &str) -> bool {
    if change_key.is_empty() {
        return false;
    }
    if folder_key == change_key {
        return true;
    }
    if !folder_key.starts_with(change_key) {
        return false;
    }
    change_key.ends_with('\\') || folder_key[change_key.len()..].starts_with('\\')
}

fn classify_changes(folder: &Path, extensions: &[String], changes: &[ChangedPath]) -> ScanRequest {
    let folder_key = normalize_key(folder);
    let mut request = ScanRequest::default();
    for change in changes {
        let path = regular_path(Path::new(&change.path));
        let key = normalize_key(&path);
        if is_same_or_ancestor(&folder_key, &key) {
            request.ancestors.insert(path);
            continue;
        }
        let direct = path
            .parent()
            .is_some_and(|parent| normalize_key(parent) == folder_key);
        if direct && watched_extension(&path, extensions) {
            request.dirty.insert(key);
        }
    }
    if !request.ancestors.is_empty() {
        let parents: HashSet<String> = request
            .ancestors
            .iter()
            .filter_map(|path| path.parent().map(normalize_key))
            .collect();
        for change in changes {
            let path = regular_path(Path::new(&change.path));
            if path
                .parent()
                .is_some_and(|parent| parents.contains(&normalize_key(parent)))
            {
                request.candidates.insert(path);
            }
        }
    }
    request
}

fn relative_suffix(folder: &Path, ancestor: &Path) -> PathBuf {
    let skip = ancestor.components().count();
    folder.components().skip(skip).collect()
}

fn resolve_folder(
    folder: &Path,
    id: Option<FileId>,
    candidates: &HashSet<PathBuf>,
    ancestors: &HashSet<PathBuf>,
) -> Option<PathBuf> {
    let id = id?;
    let mut tests = Vec::new();
    for candidate in candidates {
        if candidate.is_dir() {
            tests.push(candidate.clone());
        }
    }
    if let Some(parent) = folder.parent() {
        if let Ok(entries) = std::fs::read_dir(parent) {
            for entry in entries.flatten() {
                let path = regular_path(&entry.path());
                if path != folder && path.is_dir() {
                    tests.push(path);
                }
            }
        }
    }
    for candidate in candidates {
        if !candidate.is_dir() {
            continue;
        }
        for ancestor in ancestors {
            let suffix = relative_suffix(folder, ancestor);
            if suffix.as_os_str().is_empty() {
                continue;
            }
            let joined = candidate.join(&suffix);
            if joined.is_dir() {
                tests.push(joined);
            }
        }
    }
    tests
        .into_iter()
        .find(|path| directory_id(path) == Some(id))
}

pub(super) fn subscribe(
    app: &AppHandle,
    folder: PathBuf,
    files: Vec<PathBuf>,
    extensions: Vec<String>,
) -> (FolderQueueWatch, QueueUpdates) {
    let extensions: Vec<_> = extensions
        .into_iter()
        .map(|extension| extension.trim_start_matches('.').to_ascii_lowercase())
        .filter(|extension| !extension.is_empty())
        .collect();
    let (send, receive) = iluha_player_ui::queue_updates();
    let (signal, mut wake) = tokio::sync::watch::channel(());
    let pending = Arc::new(Mutex::new(ScanRequest::default()));
    let listener_pending = Arc::clone(&pending);
    let watch_target = Arc::new(Mutex::new(folder.clone()));
    let listener_target = Arc::clone(&watch_target);
    let extensions: Arc<[String]> = extensions.into();
    let watched_extensions = Arc::clone(&extensions);
    let file_signal = signal.clone();
    let listener = app.listen("folder-content-changed", move |event| {
        let Ok(payload) = serde_json::from_str::<FolderContentChanged>(event.payload()) else {
            return;
        };
        let folder = listener_target
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .clone();
        let request = classify_changes(&folder, &watched_extensions, &payload.changes);
        if request.is_empty() {
            return;
        }
        let mut pending = listener_pending
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        pending.dirty.extend(request.dirty);
        pending.candidates.extend(request.candidates);
        pending.ancestors.extend(request.ancestors);
        file_signal.send_replace(());
    });
    let completion_target = Arc::clone(&watch_target);
    let completion_signal = signal.clone();
    let completed = Mutex::new(HashSet::new());
    let completion = app.listen(TORRENTS_UPDATE, move |event| {
        let Ok(payload) = serde_json::from_str::<TorrentUpdate>(event.payload()) else {
            return;
        };
        let Ok(mut completed) = completed.lock() else {
            return;
        };
        let completion_folder = normalize_key(
            &completion_target
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner),
        );
        for row in payload.updates {
            let root = normalize_key(Path::new(&row.save_dir));
            let intersects = !root.is_empty()
                && completion_folder.strip_prefix(&root).is_some_and(|tail| {
                    tail.is_empty() || tail.starts_with('\\') || root.ends_with('\\')
                });
            if !intersects {
                continue;
            }
            let key = (row.id, row.info_hash, row.save_dir);
            if row.finished {
                if completed.insert(key) {
                    completion_signal.send_replace(());
                }
            } else {
                completed.remove(&key);
            }
        }
    });
    let move_target = Arc::clone(&watch_target);
    let move_listener = app.listen(PAYLOAD_MOVED_EVENT, move |event| {
        let Ok(payload) = serde_json::from_str::<TorrentPayloadMoved>(event.payload()) else {
            return;
        };
        let move_folder = move_target
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if payload.files.iter().any(|file| {
            [&file.from, &file.to].iter().any(|path| {
                path.parent()
                    .is_some_and(|parent| same_path(parent, &move_folder))
            })
        }) {
            signal.send_replace(());
        }
    });

    let initial_folder = folder;
    let initial_id = directory_id(&initial_folder);
    let worker = tauri::async_runtime::spawn(async move {
        let watched_folder = initial_folder.clone();
        let mut previous = match tauri::async_runtime::spawn_blocking(move || {
            files
                .into_iter()
                .filter(|path| {
                    path.parent()
                        .is_some_and(|parent| same_path(parent, &watched_folder))
                })
                .map(|path| {
                    let id = queue_file_id(&path);
                    (normalize_key(&path), Media { path, id })
                })
                .collect::<Snapshot>()
        })
        .await
        {
            Ok(snapshot) => snapshot,
            Err(_) => return,
        };
        let mut folder = initial_folder;
        let mut folder_id = initial_id;
        if extensions.is_empty() {
            return;
        }
        wake.mark_changed(); // Reconcile changes between constructing the queue and subscribing.
        loop {
            if wake.changed().await.is_err() {
                break;
            }
            let request = pending
                .lock()
                .map(|mut paths| std::mem::take(&mut *paths))
                .unwrap_or_default();
            let directory = folder.clone();
            let extensions = Arc::clone(&extensions);
            let scan = tauri::async_runtime::spawn_blocking(move || {
                let mut directory = directory;
                let mut folder_id = folder_id;
                let mut fresh = read_folder(&directory, &extensions, &request.dirty, &previous);
                if fresh
                    .as_ref()
                    .is_err_and(|error| error.kind() == std::io::ErrorKind::NotFound)
                {
                    if let Some(resolved) = resolve_folder(
                        &directory,
                        folder_id,
                        &request.candidates,
                        &request.ancestors,
                    ) {
                        directory = resolved;
                        folder_id = directory_id(&directory).or(folder_id);
                        fresh = read_folder(&directory, &extensions, &request.dirty, &previous);
                    }
                }
                let fresh = match fresh {
                    Ok(snapshot) => {
                        folder_id = directory_id(&directory).or(folder_id);
                        snapshot
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => Snapshot::new(),
                    Err(_) => return (directory, folder_id, previous, Vec::new()),
                };
                let changes = compare(&previous, &fresh);
                (directory, folder_id, fresh, changes)
            })
            .await;
            let Ok((next_folder, next_id, fresh, changes)) = scan else {
                return;
            };
            if next_folder != folder {
                folder = next_folder;
                let mut target = watch_target
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                target.clone_from(&folder);
                // Events under the new path could arrive before the listeners learned it.
                wake.mark_changed();
            }
            folder_id = next_id;
            previous = fresh;
            if !changes.is_empty() && send.send(changes).await.is_err() {
                break;
            }
        }
    });
    (
        FolderQueueWatch {
            app: app.clone(),
            listeners: [listener, completion, move_listener],
            worker,
        },
        receive,
    )
}

fn read_folder(
    folder: &Path,
    extensions: &[String],
    dirty: &HashSet<String>,
    previous: &Snapshot,
) -> std::io::Result<Snapshot> {
    let mut snapshot = Snapshot::new();
    for entry in std::fs::read_dir(folder)? {
        let path = entry?.path();
        let key = normalize_key(&path);
        // Reuse identities for unchanged paths, and use the same video filter as the file index.
        let id = match previous.get(&key) {
            Some(file) if !dirty.contains(&key) && file.path == path => file.id,
            _ => {
                if path
                    .to_str()
                    .and_then(|path| file_entry_at(path, extensions))
                    .is_none()
                {
                    continue;
                }
                queue_file_id(&path)
            }
        };
        snapshot.insert(key, Media { path, id });
    }
    Ok(snapshot)
}

fn compare(previous: &Snapshot, fresh: &Snapshot) -> Vec<QueueChange> {
    let mut removed: HashMap<_, _> = previous
        .iter()
        .filter(|(key, _)| !fresh.contains_key(*key))
        .collect();
    let mut added: Vec<_> = fresh
        .iter()
        .filter(|(key, _)| !previous.contains_key(*key))
        .collect();
    added.sort_unstable_by_key(|(key, _)| *key);
    let mut from_by_id = HashMap::new();
    for (key, file) in &removed {
        if let Some(id) = file.id {
            from_by_id
                .entry(id)
                .and_modify(|candidate| *candidate = None)
                .or_insert(Some(*key));
        }
    }
    let mut additions_by_id = HashMap::new();
    for (_, file) in &added {
        if let Some(id) = file.id {
            *additions_by_id.entry(id).or_insert(0) += 1;
        }
    }

    let mut changes = Vec::new();
    let mut renamed = Vec::new();
    for (key, next) in fresh {
        if let Some(old) = previous.get(key).filter(|old| old.path != next.path) {
            renamed.push((old.path.clone(), next.path.clone()));
        }
    }
    renamed.sort_unstable();
    changes.extend(
        renamed
            .into_iter()
            .map(|(from, to)| QueueChange::Rename { from, to }),
    );
    for (_, file) in added {
        let from = file
            .id
            .filter(|id| additions_by_id.get(id) == Some(&1))
            .and_then(|id| from_by_id.get(&id).copied().flatten())
            .and_then(|key| removed.remove(key));
        changes.push(match from {
            Some(old) => QueueChange::Rename {
                from: old.path.clone(),
                to: file.path.clone(),
            },
            None => QueueChange::Add(file.path.clone()),
        });
    }
    let mut removals: Vec<_> = removed
        .into_values()
        .map(|file| file.path.clone())
        .collect();
    removals.sort_unstable();
    changes.extend(removals.into_iter().map(QueueChange::Remove));
    changes
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::watcher::ChangeKind;
    use std::sync::atomic::{AtomicUsize, Ordering};

    fn temp_root(label: &str) -> PathBuf {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let root = std::env::temp_dir().join(format!(
            "iluha-folder-queue-{}-{}-{}",
            std::process::id(),
            label,
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    fn changed(path: &Path, kind: ChangeKind) -> ChangedPath {
        ChangedPath {
            path: path.to_string_lossy().into_owned(),
            root: String::new(),
            kind,
        }
    }

    fn extensions() -> Vec<String> {
        vec!["mkv".to_owned()]
    }

    #[test]
    fn classify_signals_only_for_queue_files_and_folder_ancestors() {
        let root = temp_root("classify");
        let folder = root.join("A");
        std::fs::create_dir_all(folder.join("Sub")).unwrap();
        let video = folder.join("ep.mkv");
        std::fs::write(&video, b"video").unwrap();
        let sidecar = folder.join("ep.srt");
        std::fs::write(&sidecar, b"subs").unwrap();
        let unrelated = root.join("ep.mkv");

        let ignored = classify_changes(
            &folder,
            &extensions(),
            &[
                changed(&sidecar, ChangeKind::Modified),
                changed(&folder.join("Sub"), ChangeKind::Modified),
                changed(&unrelated, ChangeKind::Created),
            ],
        );
        assert!(ignored.is_empty());

        let video_change = classify_changes(
            &folder,
            &extensions(),
            &[changed(&video, ChangeKind::Created)],
        );
        assert!(!video_change.is_empty());
        assert_eq!(video_change.dirty, HashSet::from([normalize_key(&video)]));

        let renamed_folder = root.join("B");
        let folder_change = classify_changes(
            &folder,
            &extensions(),
            &[
                changed(&folder, ChangeKind::Modified),
                changed(&renamed_folder, ChangeKind::Modified),
            ],
        );
        assert!(!folder_change.is_empty());
        assert!(folder_change.ancestors.contains(&folder));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn read_folder_compare_handles_rename_delete_reappearance_and_duplicates() {
        let root = temp_root("compare");
        let folder = root.join("Show");
        std::fs::create_dir_all(&folder).unwrap();
        let first = folder.join("01.mkv");
        let second = folder.join("02.mkv");
        std::fs::write(&first, b"one").unwrap();
        std::fs::write(&second, b"two").unwrap();
        let previous = Snapshot::new();
        let dirty = HashSet::new();
        let initial = read_folder(&folder, &extensions(), &dirty, &previous).unwrap();
        assert_eq!(initial.len(), 2);

        let moved = folder.join("01 moved.mkv");
        std::fs::rename(&first, &moved).unwrap();
        let dirty = HashSet::from([normalize_key(&first), normalize_key(&moved)]);
        let after_move = read_folder(&folder, &extensions(), &dirty, &initial).unwrap();
        assert_eq!(
            compare(&initial, &after_move),
            vec![QueueChange::Rename {
                from: first,
                to: moved,
            }]
        );

        let repeat = read_folder(&folder, &extensions(), &dirty, &after_move).unwrap();
        assert_eq!(compare(&after_move, &repeat), Vec::new());

        std::fs::remove_file(&second).unwrap();
        let dirty = HashSet::from([normalize_key(&second)]);
        let after_delete = read_folder(&folder, &extensions(), &dirty, &repeat).unwrap();
        assert_eq!(
            compare(&repeat, &after_delete),
            vec![QueueChange::Remove(second.clone())]
        );

        std::fs::write(&second, b"two again").unwrap();
        let dirty = HashSet::from([normalize_key(&second)]);
        let reappeared = read_folder(&folder, &extensions(), &dirty, &after_delete).unwrap();
        assert_eq!(
            compare(&after_delete, &reappeared),
            vec![QueueChange::Add(second)]
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn folder_rename_resolves_by_directory_identity_and_renames_entries() {
        let root = temp_root("folder-rename");
        let folder = root.join("Show");
        std::fs::create_dir_all(folder.join("Season")).unwrap();
        let episode = folder.join("Season").join("01.mkv");
        std::fs::write(&episode, b"video").unwrap();

        let initial = read_folder(
            &folder.join("Season"),
            &extensions(),
            &HashSet::new(),
            &Snapshot::new(),
        )
        .unwrap();
        let id = directory_id(&folder.join("Season")).expect("directory identity");
        let renamed = root.join("Show New");
        std::fs::rename(&folder, &renamed).unwrap();
        let new_season = renamed.join("Season");

        let request = classify_changes(
            &folder.join("Season"),
            &extensions(),
            &[
                changed(&folder, ChangeKind::Modified),
                changed(&renamed, ChangeKind::Modified),
            ],
        );
        assert!(!request.is_empty());
        assert!(request.candidates.contains(&renamed));
        assert_eq!(
            resolve_folder(
                &folder.join("Season"),
                Some(id),
                &request.candidates,
                &request.ancestors
            ),
            Some(new_season.clone())
        );
        let fresh = read_folder(&new_season, &extensions(), &HashSet::new(), &initial).unwrap();
        assert_eq!(
            compare(&initial, &fresh),
            vec![QueueChange::Rename {
                from: episode,
                to: new_season.join("01.mkv"),
            }]
        );
        let _ = std::fs::remove_dir_all(&root);
    }
}
