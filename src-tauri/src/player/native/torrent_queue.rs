use super::NativeTorrent;
use crate::torrent::types::{TorrentPayloadMoved, PAYLOAD_MOVED_EVENT};
use crate::torrent::TorrentManager;
use iluha_player_ui::{QueueChange, QueueUpdates};
use serde::Deserialize;
use std::collections::{BTreeMap, HashMap};
use std::path::{Component, Path, PathBuf, Prefix};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, EventId, Listener};

pub(super) const TORRENTS_UPDATE: &str = "torrents-update";

#[derive(Deserialize)]
pub(super) struct TorrentUpdate {
    pub updates: Vec<TorrentRow>,
}

#[derive(Deserialize, PartialEq, Eq)]
pub(super) struct TorrentRow {
    pub id: usize,
    pub info_hash: String,
    pub save_dir: String,
    pub progress_bytes: u64,
    pub finished: bool,
}

pub(super) type Moves = Arc<Mutex<HashMap<String, PathBuf>>>;

pub(super) struct MoveWatch {
    pub paths: Moves,
    app: AppHandle,
    listener: EventId,
}

impl Drop for MoveWatch {
    fn drop(&mut self) {
        self.app.unlisten(self.listener);
    }
}

pub(super) fn track_moves(app: &AppHandle) -> MoveWatch {
    let paths = Moves::default();
    let observed = paths.clone();
    let listener = app.listen(PAYLOAD_MOVED_EVENT, move |event| {
        let Ok(payload) = serde_json::from_str::<TorrentPayloadMoved>(event.payload()) else {
            return;
        };
        if let Ok(mut paths) = observed.lock() {
            paths.extend(
                payload
                    .files
                    .into_iter()
                    .map(|file| (key(&file.from), regular_path(&file.to))),
            );
        }
    });
    MoveWatch {
        paths,
        app: app.clone(),
        listener,
    }
}

pub(super) fn moved_path(moves: &HashMap<String, PathBuf>, path: &Path) -> Option<PathBuf> {
    let mut next = moves.get(&key(path))?;
    for _ in 0..moves.len() {
        let Some(target) = moves.get(&key(next)) else {
            break;
        };
        next = target;
    }
    (!same_path(path, next)).then(|| next.clone())
}

pub(super) fn regular_path(path: &Path) -> PathBuf {
    let Some(Component::Prefix(prefix)) = path.components().next() else {
        return path.to_owned();
    };
    let path_text = path.to_string_lossy();
    match prefix.kind() {
        Prefix::VerbatimDisk(_) => PathBuf::from(&path_text[4..]),
        Prefix::VerbatimUNC(..) => PathBuf::from(format!(r"\\{}", &path_text[8..])),
        _ => path.to_owned(),
    }
}

fn key(path: &Path) -> String {
    crate::watcher::normalize_key(&regular_path(path))
}

pub(super) fn same_path(left: &Path, right: &Path) -> bool {
    key(left) == key(right)
}

pub(super) fn extensions(configured: &[String], selected: &Path) -> Vec<String> {
    let mut extensions: Vec<_> = configured
        .iter()
        .map(|extension| extension.trim_start_matches('.').to_ascii_lowercase())
        .filter(|extension| !extension.is_empty())
        .collect();
    if extensions.is_empty() {
        extensions.extend(
            selected
                .extension()
                .and_then(|ext| ext.to_str())
                .map(str::to_ascii_lowercase),
        );
    }
    extensions
}

enum Signal {
    Progress(TorrentRow),
    Moved(TorrentPayloadMoved),
}

pub(super) struct TorrentQueueWatch {
    app: AppHandle,
    listeners: [EventId; 2],
    worker: tauri::async_runtime::JoinHandle<()>,
}

impl Drop for TorrentQueueWatch {
    fn drop(&mut self) {
        for id in self.listeners {
            self.app.unlisten(id);
        }
        self.worker.abort();
    }
}

pub(super) fn subscribe(
    app: &AppHandle,
    torrent: NativeTorrent,
    manager: Arc<TorrentManager>,
    extensions: Vec<String>,
    mut previous: BTreeMap<usize, PathBuf>,
) -> (TorrentQueueWatch, QueueUpdates) {
    let (send, receive) = iluha_player_ui::queue_updates();
    let (signal, mut events) = tokio::sync::mpsc::unbounded_channel();
    let progress = signal.clone();
    let id = torrent.id;
    let hash = torrent.info_hash.clone();
    let progress_listener = app.listen(TORRENTS_UPDATE, move |event| {
        if let Ok(payload) = serde_json::from_str::<TorrentUpdate>(event.payload()) {
            if let Some(row) = payload
                .updates
                .into_iter()
                .find(|row| row.id == id && row.info_hash == hash)
            {
                let _ = progress.send(Signal::Progress(row));
            }
        }
    });
    let hash = torrent.info_hash.clone();
    let move_listener = app.listen(PAYLOAD_MOVED_EVENT, move |event| {
        if let Ok(payload) = serde_json::from_str::<TorrentPayloadMoved>(event.payload()) {
            if payload.id == id && payload.info_hash == hash {
                let _ = signal.send(Signal::Moved(payload));
            }
        }
    });
    let worker = tauri::async_runtime::spawn(async move {
        let extensions: Arc<[String]> = extensions.into();
        let mut last = None;
        while let Some(event) = events.recv().await {
            let (changes, detached) = match event {
                Signal::Progress(row) => {
                    if last.as_ref() == Some(&row) || manager.is_rewriting() {
                        continue;
                    }
                    let manager = manager.clone();
                    let info_hash = torrent.info_hash.clone();
                    let extensions = extensions.clone();
                    let snapshot = tauri::async_runtime::spawn_blocking(move || {
                        manager.player_queue_files(id, &info_hash, &extensions)
                    })
                    .await;
                    let Ok(Ok(snapshot)) = snapshot else { continue };
                    last = Some(row);
                    let changes = compare(&previous, &snapshot);
                    previous = snapshot;
                    (changes, false)
                }
                Signal::Moved(moved) => {
                    let paths: HashMap<_, _> = moved
                        .files
                        .iter()
                        .map(|file| (key(&file.from), regular_path(&file.to)))
                        .collect();
                    for path in previous.values_mut() {
                        if let Some(target) = paths.get(&key(path)) {
                            *path = target.clone();
                        }
                    }
                    let changes = moved
                        .files
                        .into_iter()
                        .map(|file| QueueChange::Rename {
                            from: regular_path(&file.from),
                            to: regular_path(&file.to),
                        })
                        .collect();
                    (changes, moved.detached)
                }
            };
            if !changes.is_empty() && send.send(changes).await.is_err() {
                break;
            }
            if detached {
                break;
            }
        }
    });
    (
        TorrentQueueWatch {
            app: app.clone(),
            listeners: [progress_listener, move_listener],
            worker,
        },
        receive,
    )
}

fn compare(
    previous: &BTreeMap<usize, PathBuf>,
    fresh: &BTreeMap<usize, PathBuf>,
) -> Vec<QueueChange> {
    let mut changes = Vec::new();
    for (index, path) in fresh {
        match previous.get(index) {
            Some(old) if !same_path(old, path) => changes.push(QueueChange::Rename {
                from: old.clone(),
                to: path.clone(),
            }),
            Some(_) => (),
            None => changes.push(QueueChange::Add(path.clone())),
        }
    }
    changes.extend(
        previous
            .iter()
            .filter(|(index, _)| !fresh.contains_key(*index))
            .map(|(_, path)| QueueChange::Remove(path.clone())),
    );
    changes
}
