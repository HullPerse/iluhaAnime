#![allow(
    linker_messages,
    clippy::needless_pass_by_value,
    clippy::unnecessary_wraps,
    clippy::missing_panics_doc,
    clippy::large_stack_frames
)]

use futures::FutureExt;
use std::collections::{HashMap, HashSet};
use std::num::NonZeroU32;
use std::sync::Arc;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_opener::OpenerExt;

mod anilist;
mod app_db;
mod command_ctx;
mod discord;
pub mod ipc_bindings;
mod manga;
mod netdiag;
mod network;
mod news;
mod setup;
mod startup;
mod sync_utils;

#[cfg(feature = "bench-api")]
#[doc(hidden)]
pub mod benchmark_api {
    pub use crate::anilist::library::anime_full_query;
    pub use crate::anilist::media::{
        anime_by_id_query, anime_by_ids_query, anime_trailer_query, collect_titles, parse_animedia,
        MEDIA_CORE_SELECTION, MEDIA_DETAIL_EXTRA_SELECTION, MEDIA_LIST_EXTRA_SELECTION,
        MEDIA_RELATIONS_SELECTION, MEDIA_TRAILER_SELECTION,
    };
    pub use crate::anilist::{franchise_query_body, franchise_query_metrics};
    pub use crate::file_index::{parse_file_query, FileIndexer};
    pub use crate::game::chip8::{Chip8, Quirks, MAX_PROGRAM_BYTES};
    pub use crate::player::snapshot::{apply_observed_property, PlaybackSnapshot};
    pub use crate::scrapers::clients::{
        acquire_scraper_slot, build_client, build_client_inner, build_nekobt_client,
        build_rutracker_client_with_ua, decode_rutracker_page, is_rutracker_challenge,
        RUTRACKER_DEFAULT_UA,
    };
    pub use crate::scrapers::details::{parse_torrent_detail_html, TorrentDetails};
    pub use crate::torrent::helpers::{ignored_payload_paths, part_file_path, PayloadFile};
    pub use crate::user_assets::{compare_cover_bytes, make_thumb336, CoverDiff};
    pub use crate::watcher::FolderWatcher;

    /// Offline fixture hooks for `benches/stream_history.rs`. The real
    /// commands are AppHandle-bound; these wrappers take a plain connection so
    /// the history reads can be measured without a Tauri runtime, against the
    /// exact SQL the commands run.
    pub mod stream_history {
        use rusqlite::{params, Connection};

        pub use crate::app_db::{
            for_anime_in, last_for_anime_in, progress_in, recent_in, StreamHistoryEntry,
            StreamHistoryProgress,
        };

        pub fn open_fixture() -> Result<Connection, String> {
            let connection = Connection::open_in_memory()
                .map_err(|error| format!("bench stream history connection: {error}"))?;
            crate::app_db::schema::initialize_schema(&connection)?;
            Ok(connection)
        }

        /// Writes `rows` episodes spread over `anime` titles, newest last, so
        /// the `updated_at` index is dense rather than all-equal.
        pub fn seed(connection: &Connection, rows: usize, anime: usize) -> Result<(), String> {
            let transaction = connection
                .unchecked_transaction()
                .map_err(|error| format!("bench stream history transaction: {error}"))?;
            {
                let mut statement = transaction
                    .prepare(
                        "INSERT INTO stream_history (
                            anime_id, episode_id, slug, title, cover, anilist_id,
                            episode_number, episode_title, episode_cover,
                            position, duration, updated_at
                         ) VALUES (?1, ?2, ?3, ?4, NULL, NULL, ?5, NULL, NULL, ?6, ?7, ?8)",
                    )
                    .map_err(|error| format!("bench stream history prepare: {error}"))?;
                for index in 0..rows {
                    let anime_id = format!("{}", index % anime);
                    let episode = (index / anime) as i64 + 1;
                    statement
                        .execute(params![
                            anime_id,
                            format!("ep-{index}"),
                            format!("{anime_id}--title-anime"),
                            format!("Title {anime_id}"),
                            episode,
                            600.0,
                            1440.0,
                            index as i64
                        ])
                        .map_err(|error| format!("bench stream history insert: {error}"))?;
                }
            }
            transaction
                .commit()
                .map_err(|error| format!("bench stream history commit: {error}"))
        }
    }

    /// Offline fixture hooks for `benches/unified_index.rs`. The real commands
    /// are AppHandle-bound; these wrappers take a plain connection so the
    /// recall queries can be measured without a Tauri runtime.
    pub mod unified_index {
        use rusqlite::Connection;

        pub use crate::app_db::unified_index::{
            prune_unified_index_scope_inner, upsert_unified_index_batch,
        };
        pub use crate::app_db::{LearningStatRow, UnifiedIndexEntry, UnifiedIndexEntryInput};

        pub fn open_fixture() -> Result<Connection, String> {
            let connection = Connection::open_in_memory()
                .map_err(|error| format!("bench unified index connection: {error}"))?;
            crate::app_db::schema::initialize_schema(&connection)?;
            Ok(connection)
        }

        #[must_use]
        pub fn normalize(value: &str) -> String {
            crate::app_db::normalize_index_text(value)
        }

        pub fn seed(
            connection: &mut Connection,
            entries: &[UnifiedIndexEntryInput],
        ) -> Result<(), String> {
            let transaction = connection
                .transaction()
                .map_err(|error| format!("bench unified index transaction: {error}"))?;
            crate::app_db::upsert_unified_index_batch(
                &transaction,
                entries,
                crate::app_db::db::now_seconds(),
            )?;
            transaction
                .commit()
                .map_err(|error| format!("bench unified index commit: {error}"))
        }

        pub fn search(
            connection: &Connection,
            query: &str,
            scope: Option<&str>,
            limit: u32,
        ) -> Result<Vec<UnifiedIndexEntry>, String> {
            crate::app_db::search_unified_index_inner(connection, query, scope, limit)
        }

        pub fn learning_stats(
            connection: &Connection,
            cutoff: i64,
        ) -> Result<Vec<LearningStatRow>, String> {
            crate::app_db::list_learning_stats_inner(connection, cutoff)
        }

        pub fn record_value(
            connection: &Connection,
            normalized: &str,
            scope: Option<&str>,
            column: &str,
            now: i64,
        ) -> Result<usize, String> {
            crate::app_db::record_value_action_inner(connection, normalized, scope, column, now)
        }
    }

    pub use crate::app_db::schema::initialize_schema;
    pub use crate::file_index::FileEntry;

    /// Exact sidecar scan used after `file-loaded`, exposed for the latency
    /// bench. The real command walks the same directories on the blocking
    /// pool; this wrapper only counts the result.
    pub mod player_sidecar {
        #[derive(Debug, Clone, Copy)]
        pub struct SidecarScanOutcome {
            pub tracks: usize,
        }

        pub async fn scan(
            path: String,
            audio_extensions: Vec<String>,
            subtitle_extensions: Vec<String>,
            subfolders: bool,
        ) -> SidecarScanOutcome {
            let tracks =
                crate::scan_sidecar_tracks(path, audio_extensions, subtitle_extensions, subfolders)
                    .await
                    .expect("bench sidecar scan");
            SidecarScanOutcome {
                tracks: tracks.len(),
            }
        }
    }
    pub use crate::torrent::disk::allocated_bytes;
    pub use crate::torrent::types::{FilePriority, TorrentFileInfo};
    pub use crate::TorrentFilesBatchEntry;

    /// Exact player folder walk used by `scan_video_folder` and
    /// `scan_video_folders`, exposed so the scan-latency bench measures the
    /// production loop instead of a copy of it.
    pub mod player_scan {
        use std::sync::atomic::{AtomicU64, Ordering};

        #[derive(Debug, Clone, Copy)]
        pub struct PlayerScanOutcome {
            pub files: usize,
            pub skipped: u64,
            pub bytes: u64,
            pub progress_events: u64,
        }

        #[must_use]
        pub fn walk_player_folder(
            path: &str,
            extensions: Vec<String>,
            threads: usize,
        ) -> PlayerScanOutcome {
            let ext_list = crate::video_ext_list(extensions);
            let progress = AtomicU64::new(0);
            let result = crate::walk_video_folder(path, &ext_list, threads, &|_| {
                progress.fetch_add(1, Ordering::Relaxed);
            })
            .expect("bench player folder walk");
            PlayerScanOutcome {
                files: result.entries.len(),
                skipped: result.skipped,
                bytes: result.entries.iter().map(|entry| entry.size).sum(),
                progress_events: progress.load(Ordering::Relaxed),
            }
        }
    }
}
mod auth;
mod bencode;
mod cards;
mod daily;
mod deeplink;
mod emoji;
mod errors;
mod ffmpeg;
mod file_index;
mod game;
mod host_stats;
#[cfg(test)]
mod mem_layout;
mod player;
mod player_files;
mod poster;
mod progress;
mod realcugan;
mod repro;
mod reset;
mod rife;
mod scrapers;
mod screenshot;
mod shaders;
mod stream;
mod tenrai;
mod toast;
mod torrent;
mod user_assets;
mod video;
mod watcher;
use file_index::FileEntry;
use torrent::{
    CreatedTorrent, FilePriority, TorrentCheckResult, TorrentDiagnostics, TorrentFileInfo,
    TorrentInfo, TorrentInfoResult, TorrentLimits, TorrentManager, TorrentResumeResult,
};
use video::{ActiveChildren, CancelFlag};

#[derive(Clone, serde::Serialize, serde::Deserialize)]
struct NotificationConfig {
    enabled: bool,
    on_complete: bool,
    on_error: bool,
    #[serde(default = "default_health")]
    on_health: bool,
}

const fn default_health() -> bool {
    true
}

impl Default for NotificationConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            on_complete: true,
            on_error: true,
            on_health: true,
        }
    }
}

#[derive(serde::Serialize)]
struct TorrentUpdatePayload {
    updates: Vec<TorrentInfo>,
    removed: Vec<usize>,
    reset: bool,
}

#[derive(PartialEq)]
struct TorrentUpdateSignature {
    id: usize,
    state: String,
    progress_bytes: u64,
    download_speed_bits: u64,
    upload_speed_bits: u64,
    peers_connected: usize,
    finished: bool,
    error: Option<String>,
    total_bytes: u64,
    uploaded_bytes: u64,
    sequential_download: bool,
    sequential_file: Option<usize>,
    download_order: Vec<usize>,
    missing_files: bool,
    external_changes: bool,
    external_changed_files: Vec<String>,
}

const TORRENT_HEARTBEAT_TICKS: u32 = 30;
const TORRENT_VERIFY_PER_TICK: usize = 2;

fn torrent_health_event_key(info_hash: &str, missing: bool, changed_files: &[String]) -> String {
    use sha2::{Digest, Sha256};

    if missing {
        return format!("torrent-health:{info_hash}:missing");
    }

    let mut digest = Sha256::new();
    for file in changed_files {
        digest.update(file.as_bytes());
        digest.update([0]);
    }
    let files_digest = hex::encode(digest.finalize());
    format!("torrent-health:{info_hash}:external:{files_digest}")
}

#[derive(Default)]
struct TorrentTickState {
    prev_states: HashMap<usize, (bool, Option<String>)>,
    notified_errors: HashMap<usize, String>,
    notified_health: HashMap<usize, String>,
    paused_on_disk_full: HashSet<usize>,
    cleanup_counter: u32,
    ticks_since_emit: u32,
    first_run: bool,
    last_emitted: Vec<TorrentUpdateSignature>,
}

fn is_disk_full_error(error: &str) -> bool {
    let lowered = error.to_lowercase();
    [
        "no space left",
        "not enough space",
        "not enough free disk space",
        "disk full",
        "os error 112",
        "enospc",
    ]
    .iter()
    .any(|needle| lowered.contains(needle))
}

#[allow(clippy::too_many_lines)]
async fn run_torrent_update_tick(
    app: &tauri::AppHandle,
    manager: &Arc<TorrentManager>,
    state: &mut TorrentTickState,
) {
    if manager.is_rewriting() {
        return;
    }
    let verifier = Arc::clone(manager);
    let torrents = tokio::task::spawn_blocking(move || {
        // Rename the finished `.part` payloads first: the watcher ignore set
        // is rebuilt after this task, so a payload that just reached its
        // final name is not dropped from the events the watcher delivers.
        verifier.finalize_part_files_pass();
        let mut torrents = verifier.collect_torrents();
        verifier.verify_pending_missing(&mut torrents, TORRENT_VERIFY_PER_TICK);
        verifier.watch_external_files(&mut torrents);
        torrents
    })
    .await
    .expect("torrent verification task panicked");
    let watcher_state = app.state::<std::sync::Mutex<watcher::FolderWatcher>>();
    let (download_roots, download_files) = manager.active_download_paths();
    if let Ok(watcher) = watcher_state.lock() {
        watcher.set_ignored_paths(download_roots, download_files);
    }
    let signature: Vec<TorrentUpdateSignature> = torrents
        .iter()
        .map(|t| TorrentUpdateSignature {
            id: t.id,
            state: t.state.clone(),
            progress_bytes: t.progress_bytes,
            download_speed_bits: t.download_speed.to_bits(),
            upload_speed_bits: t.upload_speed.to_bits(),
            peers_connected: t.peers_connected,
            finished: t.finished,
            error: t.error.clone(),
            total_bytes: t.total_bytes,
            uploaded_bytes: t.uploaded_bytes,
            sequential_download: t.sequential_download,
            sequential_file: t.sequential_file,
            download_order: t.download_order.clone(),
            missing_files: t.missing_files,
            external_changes: t.external_changes,
            external_changed_files: t.external_changed_files.clone(),
        })
        .collect();
    // The UI already keeps the full list. Sending every torrent on every tick
    // duplicates hundreds of KiB while one or two downloads move. Only a
    // changed order or the first frame needs a full reset; otherwise send the
    // rows whose signature changed. A heartbeat keeps the channel observable
    // without carrying the snapshot again.
    let order_changed = state.first_run
        || torrents.len() != state.last_emitted.len()
        || torrents
            .iter()
            .zip(state.last_emitted.iter())
            .any(|(torrent, last)| torrent.id != last.id);
    let previous: HashMap<usize, &TorrentUpdateSignature> = state
        .last_emitted
        .iter()
        .map(|item| (item.id, item))
        .collect();
    let updates: Vec<TorrentInfo> = if order_changed {
        torrents.clone()
    } else {
        torrents
            .iter()
            .zip(signature.iter())
            .filter_map(|(torrent, current)| {
                previous
                    .get(&current.id)
                    .is_none_or(|last| *last != current)
                    .then(|| torrent.clone())
            })
            .collect()
    };
    let heartbeat_due = state.ticks_since_emit >= TORRENT_HEARTBEAT_TICKS;
    if state.first_run || order_changed || heartbeat_due || !updates.is_empty() {
        let payload = TorrentUpdatePayload {
            updates,
            removed: Vec::new(),
            reset: state.first_run || order_changed,
        };
        let _ = app.emit("torrents-update", &payload);
        state.last_emitted = signature;
        state.ticks_since_emit = 0;
    } else {
        state.ticks_since_emit += 1;
    }

    if state.first_run {
        for t in &torrents {
            state
                .prev_states
                .insert(t.id, (t.finished, t.error.clone()));
        }
        state.first_run = false;
    } else {
        let mut reveal = Vec::with_capacity(16);
        let mut pause_on_disk_full = Vec::with_capacity(16);
        {
            let cfg_state = app.state::<std::sync::Mutex<NotificationConfig>>();
            let cfg = crate::sync_utils::lock_or_recover(&cfg_state, "notification config");

            for t in &torrents {
                let prev = state.prev_states.get(&t.id);
                let prev_finished = prev.is_some_and(|(f, _)| *f);

                if t.finished && !prev_finished {
                    reveal.push(t.id);
                }
                if t.error.as_deref().is_some_and(is_disk_full_error) {
                    pause_on_disk_full.push(t.id);
                } else {
                    state.paused_on_disk_full.remove(&t.id);
                }

                if cfg.enabled {
                    if cfg.on_complete && t.finished && !prev_finished && t.total_bytes > 0 {
                        let _ = app.emit(
                            "show-notification",
                            serde_json::json!({
                                "titleKey": "torrent.notify.complete.title",
                                "body": &t.name,
                                "type": "success",
                                "eventKey": format!(
                                    "torrent-complete:{}:{}",
                                    t.id, t.info_hash
                                ),
                                "action": {
                                    "source": "folder",
                                    "path": &t.save_dir,
                                },
                            }),
                        );
                    }

                    if cfg.on_error {
                        if let Some(error) = t.error.as_deref() {
                            let already_notified = state
                                .notified_errors
                                .get(&t.id)
                                .is_some_and(|last| last == error);
                            if !already_notified {
                                let msg = format!("{}: {}", t.name, error);
                                let _ = app.emit(
                                    "show-notification",
                                    serde_json::json!({
                                        "titleKey": "torrent.notify.error.title",
                                        "body": &msg,
                                        "type": "error",
                                        "action": {
                                            "source": "folder",
                                            "path": &t.save_dir,
                                        },
                                    }),
                                );
                                state.notified_errors.insert(t.id, error.to_string());
                            }
                        }
                    }

                    if cfg.on_health {
                        let unhealthy = t.missing_files || t.external_changes;
                        let event_key = unhealthy.then(|| {
                            torrent_health_event_key(
                                &t.info_hash,
                                t.missing_files,
                                &t.external_changed_files,
                            )
                        });
                        if let Some(event_key) =
                            event_key.filter(|key| state.notified_health.get(&t.id) != Some(key))
                        {
                            let (body_key, body_vars) = if t.missing_files {
                                (
                                    "torrent.notify.health.missing",
                                    serde_json::json!({ "name": &t.name }),
                                )
                            } else {
                                (
                                    "torrent.notify.health.external",
                                    serde_json::json!({
                                        "name": &t.name,
                                        "count": t.external_changed_files.len(),
                                    }),
                                )
                            };
                            let _ = app.emit(
                                "show-notification",
                                serde_json::json!({
                                    "titleKey": "torrent.notify.health.title",
                                    "bodyKey": body_key,
                                    "bodyVars": body_vars,
                                    "type": "warning",
                                    "eventKey": &event_key,
                                    "action": {
                                        "source": "folder",
                                        "path": &t.save_dir,
                                    },
                                }),
                            );
                            state.notified_health.insert(t.id, event_key);
                        } else if !unhealthy {
                            state.notified_health.remove(&t.id);
                        }
                    }
                }

                state
                    .prev_states
                    .insert(t.id, (t.finished, t.error.clone()));
            }
        }

        for id in reveal {
            let manager = Arc::clone(manager);
            let _ = tokio::task::spawn_blocking(move || manager.reconcile_torrent(id)).await;
        }
        for id in pause_on_disk_full {
            if state.paused_on_disk_full.insert(id) {
                manager.pause_for_disk_full(id).await;
            }
        }
    }

    let current_ids: HashSet<usize> = torrents.iter().map(|t| t.id).collect();
    state.prev_states.retain(|id, _| current_ids.contains(id));
    state
        .notified_errors
        .retain(|id, _| current_ids.contains(id));
    state
        .notified_health
        .retain(|id, _| current_ids.contains(id));
    state
        .paused_on_disk_full
        .retain(|id| current_ids.contains(id));

    manager.advance_sequential_torrents().await;
    manager.start_pending_torrents().await;
    manager.process_repair_requests().await;

    state.cleanup_counter += 1;
    if state.cleanup_counter >= 10 {
        state.cleanup_counter = 0;
        let cleaner = Arc::clone(manager);
        if let Err(error) = tokio::task::spawn_blocking(move || {
            cleaner.reconcile_file_visibility();
            // A payload that vanished from disk only costs a stat per
            // unfinished selected file, so the sweep runs with the pass.
            cleaner.detect_missing_payloads();
        })
        .await
        {
            tracing::warn!("unselected file cleanup task failed: {error}");
        }
    }
}

pub(crate) struct TorrentBackend {
    cell: tokio::sync::OnceCell<Result<Arc<TorrentManager>, String>>,
    notify: tokio::sync::Notify,
}

async fn backend_manager(
    backend: &tauri::State<'_, TorrentBackend>,
) -> Result<Arc<TorrentManager>, String> {
    tokio::time::timeout(std::time::Duration::from_secs(120), async {
        loop {
            if let Some(ready) = backend.cell.get() {
                return ready.clone();
            }
            backend.notify.notified().await;
        }
    })
    .await
    .map_err(|_| "torrent engine is still starting".to_string())?
}

#[tauri::command]
async fn start_torrent_download(
    magnet: String,
    save_dir: String,
    only_files: Option<Vec<usize>>,
    sub_folder: Option<String>,
    sequential: Option<bool>,
    required_bytes: Option<u64>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<usize, String> {
    if let Some(required) = required_bytes.filter(|value| *value > 0) {
        torrent::helpers::ensure_free_space_for(std::path::Path::new(&save_dir), required)
            .map_err(|error| format!("{error:#}"))?;
    }
    backend_manager(&manager)
        .await?
        .add_torrent(
            magnet,
            save_dir,
            only_files,
            sub_folder,
            sequential.unwrap_or(false),
        )
        .await
        .map_err(|e| format!("{e:#}"))
}

#[tauri::command]
async fn get_torrent_info(
    magnet: String,
    save_dir: String,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<TorrentInfoResult, String> {
    backend_manager(&manager)
        .await?
        .get_torrent_info(magnet, save_dir)
        .await
}

#[tauri::command]
async fn start_torrent_download_from_file(
    file_bytes: Vec<u8>,
    save_dir: String,
    only_files: Option<Vec<usize>>,
    sub_folder: Option<String>,
    sequential: Option<bool>,
    required_bytes: Option<u64>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<usize, String> {
    if let Some(required) = required_bytes.filter(|value| *value > 0) {
        torrent::helpers::ensure_free_space_for(std::path::Path::new(&save_dir), required)
            .map_err(|error| format!("{error:#}"))?;
    }
    backend_manager(&manager)
        .await?
        .add_torrent_from_bytes(
            file_bytes,
            save_dir,
            only_files,
            sub_folder,
            sequential.unwrap_or(false),
        )
        .await
        .map_err(|e| format!("{e:#}"))
}

#[tauri::command]
async fn get_torrent_info_from_file(
    file_bytes: Vec<u8>,
    save_dir: String,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<TorrentInfoResult, String> {
    backend_manager(&manager)
        .await?
        .get_torrent_info_from_bytes(file_bytes, save_dir)
        .await
}

#[tauri::command]
async fn list_torrents(
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<Vec<TorrentInfo>, String> {
    let backend = backend_manager(&manager).await?;
    let mut torrents = backend.collect_torrents();
    backend.watch_external_files(&mut torrents);
    Ok(torrents)
}

#[tauri::command]
async fn create_torrent_from_folder(
    source_dir: String,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<CreatedTorrent, String> {
    backend_manager(&manager)
        .await?
        .create_torrent_from_folder(source_dir)
        .await
        .map_err(|e| format!("{e:#}"))
}

#[tauri::command]
fn save_created_torrent(from: String, to: String, app: tauri::AppHandle) -> Result<(), String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("could not resolve the app data dir: {error}"))?;
    let cache = app_data
        .join("created_torrents")
        .canonicalize()
        .map_err(|error| format!("there is nothing to save: {error}"))?;
    let source = std::path::Path::new(&from)
        .canonicalize()
        .map_err(|error| format!("the torrent file is gone: {error}"))?;
    if !source.starts_with(&cache) {
        return Err("refusing to copy a file outside the created-torrents cache".to_string());
    }
    std::fs::copy(&source, &to).map_err(|error| format!("could not save the torrent: {error}"))?;
    Ok(())
}

#[tauri::command]
async fn pause_torrent(
    id: usize,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    backend_manager(&manager)
        .await?
        .pause_torrent(id, info_hash)
        .await
        .map_err(|e| format!("{e:#}"))
}

#[tauri::command]
async fn resume_torrent(
    id: usize,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<TorrentResumeResult, String> {
    backend_manager(&manager)
        .await?
        .resume_torrent(id, info_hash)
        .await
        .map_err(|e| format!("{e:#}"))
}

#[tauri::command]
async fn remove_torrent(
    id: usize,
    delete_files: bool,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    backend_manager(&manager)
        .await?
        .remove_torrent(id, delete_files, info_hash)
        .await
        .map_err(|e| format!("{e:#}"))
}

fn require_saved_player_folder(
    watcher: &std::sync::Mutex<watcher::FolderWatcher>,
    folder: &str,
) -> Result<(), String> {
    if watcher
        .lock()
        .map_err(|error| error.to_string())?
        .has_saved_root(folder)
    {
        Ok(())
    } else {
        Err("saved player folder is unavailable".into())
    }
}

#[tauri::command]
async fn recycle_player_folder_files(
    folder: String,
    paths: Vec<String>,
    watcher: tauri::State<'_, std::sync::Mutex<watcher::FolderWatcher>>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<Vec<player_files::FileFailure>, String> {
    require_saved_player_folder(&watcher, &folder)?;
    let torrents = manager
        .cell
        .get()
        .and_then(|manager| manager.as_ref().ok())
        .cloned();
    tokio::task::spawn_blocking(move || {
        let root = std::path::Path::new(&folder)
            .canonicalize()
            .map_err(|error| error.to_string())?;
        let mut files = std::collections::BTreeSet::new();
        let mut failures = Vec::new();
        for path in paths {
            match player_files::file_in_root(&root, std::path::Path::new(&path)) {
                Ok(file)
                    if torrents
                        .as_ref()
                        .is_some_and(|manager| manager.manages_player_file(&file)) =>
                {
                    failures.push(player_files::FileFailure {
                        path,
                        error: "File belongs to a torrent. Remove it from the torrent file list."
                            .into(),
                    });
                }
                Ok(file) => {
                    files.insert(file);
                }
                Err(error) => failures.push(player_files::FileFailure {
                    path,
                    error: error.to_string(),
                }),
            }
        }
        failures.extend(player_files::recycle_files(files.into_iter().collect()));
        Ok(failures)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn recycle_player_torrent_files(
    id: usize,
    info_hash: String,
    indices: Vec<usize>,
    extras: Vec<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<Vec<player_files::FileFailure>, String> {
    backend_manager(&manager)
        .await?
        .recycle_player_torrent_files(id, &info_hash, indices, extras)
        .await
        .map_err(|error| format!("{error:#}"))
}

#[tauri::command]
async fn preview_player_torrent_move(
    id: usize,
    info_hash: String,
    folder: String,
    watcher: tauri::State<'_, std::sync::Mutex<watcher::FolderWatcher>>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<String, String> {
    require_saved_player_folder(&watcher, &folder)?;
    let manager = backend_manager(&manager).await?;
    tokio::task::spawn_blocking(move || {
        manager
            .preview_player_move(id, &info_hash, std::path::Path::new(&folder))
            .map(|path| path.to_string_lossy().into_owned())
            .map_err(|error| format!("{error:#}"))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn move_player_torrent(
    id: usize,
    info_hash: String,
    folder: String,
    destination: String,
    remove: bool,
    watcher: tauri::State<'_, std::sync::Mutex<watcher::FolderWatcher>>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    require_saved_player_folder(&watcher, &folder)?;
    backend_manager(&manager)
        .await?
        .move_player_torrent(id, &info_hash, folder.into(), destination.into(), remove)
        .await
        .map_err(|error| format!("{error:#}"))
}

#[tauri::command]
async fn list_partial_leftovers(
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<Vec<torrent::PartialLeftover>, String> {
    let backend = backend_manager(&manager).await?;
    tokio::task::spawn_blocking(move || backend.list_partial_leftovers())
        .await
        .map_err(|error| format!("leftover listing task failed: {error}"))
}

#[tauri::command]
async fn clear_partial_leftovers(
    hashes: Option<Vec<String>>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<u64, String> {
    let backend = backend_manager(&manager).await?;
    tokio::task::spawn_blocking(move || backend.clear_partial_leftovers(hashes.as_deref()))
        .await
        .map_err(|error| format!("leftover cleanup task failed: {error}"))
}

#[derive(Clone, serde::Serialize, serde::Deserialize)]
struct VideoFileEntry {
    path: String,
    name: String,
    size: u64,
}

#[derive(Clone, serde::Serialize)]
struct SidecarTrack {
    path: String,
    name: String,
    kind: String,
}

#[derive(Clone, serde::Serialize)]
struct FolderScanResult {
    path: String,
    entries: Vec<VideoFileEntry>,
    skipped: u64,
}

/// Progress events are IPC wakeups on the UI thread; one per 250 walked files
/// keeps the counting indicator alive without flooding it on big libraries.
const SCAN_PROGRESS_EVERY: u64 = 250;

/// Walks one folder. Returns `Err` only for the rayon busy case (retried and
/// serialized by `FileIndexer::retry_scan_blocking`); unreadable entries and
/// files are skipped with a warning so one bad file never fails a whole saved
/// folder. `threads` is the `scanThreads` setting (0 = one per logical core)
/// and selects the dedicated scan pool.
fn walk_video_folder(
    path: &str,
    ext_list: &[String],
    threads: usize,
    on_progress: &dyn Fn(u64),
) -> Result<FolderScanResult, String> {
    let mut entries = Vec::new();
    let mut walked: u64 = 0;
    let mut skipped: u64 = 0;

    for entry in jwalk::WalkDir::new(path)
        .follow_links(false)
        .skip_hidden(true)
        .parallelism(file_index::FileIndexer::scan_parallelism(threads))
    {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) if error.is_busy() => return Err(format!("scan error: {error}")),
            Err(error) => {
                skipped += 1;
                tracing::warn!("scan_video_folder: skipping unreadable entry: {error}");
                continue;
            }
        };

        if entry.file_type().is_dir() {
            continue;
        }

        walked += 1;

        if walked.is_multiple_of(SCAN_PROGRESS_EVERY) {
            on_progress(walked);
        }

        let file_path = entry.path();
        if let Some(ext) = file_path.extension().and_then(|ext| ext.to_str()) {
            if ext_list.iter().any(|known| ext.eq_ignore_ascii_case(known)) {
                let name = file_path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string();
                let size = match std::fs::metadata(&file_path) {
                    Ok(meta) => meta.len(),
                    Err(error) => {
                        skipped += 1;
                        tracing::warn!(
                            "scan_video_folder: skipping unreadable file {}: {error}",
                            file_path.to_string_lossy()
                        );
                        continue;
                    }
                };
                entries.push(VideoFileEntry {
                    path: file_path.to_string_lossy().to_string(),
                    name,
                    size,
                });
            }
        }
    }
    if skipped > 0 {
        tracing::warn!("scan_video_folder: skipped {skipped} unreadable entries in {path}");
    }
    Ok(FolderScanResult {
        path: path.to_string(),
        entries,
        skipped,
    })
}

fn video_ext_list(extensions: Vec<String>) -> Vec<String> {
    extensions
        .into_iter()
        .map(|e| e.trim_start_matches('.').to_string())
        .filter(|e| !e.is_empty())
        .collect()
}

#[cfg(test)]
mod http_matrix_tests;

#[cfg(test)]
mod scan_tests {
    use super::{is_disk_full_error, video_ext_list, walk_video_folder};
    use std::sync::atomic::{AtomicU64, Ordering};

    static FIXTURE_COUNTER: AtomicU64 = AtomicU64::new(0);

    fn fixture_root(tag: &str) -> std::path::PathBuf {
        let id = FIXTURE_COUNTER.fetch_add(1, Ordering::SeqCst);
        std::env::temp_dir().join(format!(
            "iluha_walk_test_{}_{}_{id}",
            std::process::id(),
            tag
        ))
    }

    fn write_tree(root: &std::path::Path) {
        let show = root.join("Show");
        std::fs::create_dir_all(&show).expect("fixture dir");
        for file in 0..5 {
            std::fs::write(show.join(format!("ep{file:02}.mkv")), b"x").expect("fixture video");
        }
        std::fs::write(show.join("subs.srt"), b"x").expect("fixture subs");
        std::fs::write(root.join("movie.MKV"), b"x").expect("fixture movie");
    }

    #[test]
    fn walk_matches_video_case_insensitively_and_reports_progress() {
        let root = fixture_root("basic");
        write_tree(&root);
        let ext_list = video_ext_list(vec!["mkv".to_string(), ".mp4".to_string()]);
        let progress_calls = std::cell::Cell::new(0);
        // 6 files stay below the progress threshold; the closure must simply run.
        let result = walk_video_folder(&root.to_string_lossy(), &ext_list, 2, &|_| {
            progress_calls.set(progress_calls.get() + 1);
        })
        .expect("walk should succeed");
        let _ = std::fs::remove_dir_all(&root);
        assert_eq!(result.path, root.to_string_lossy());
        assert_eq!(result.entries.len(), 6);
        assert_eq!(result.skipped, 0);
        assert!(result.entries.iter().any(|entry| entry.name == "movie.MKV"));
        assert_eq!(progress_calls.get(), 0);
    }

    #[test]
    fn walk_on_missing_root_resolves_empty() {
        let missing = fixture_root("missing").join("nope");
        let ext_list = video_ext_list(vec!["mkv".to_string()]);
        let result = walk_video_folder(&missing.to_string_lossy(), &ext_list, 2, &|_| {})
            .expect("missing root must not fail the scan");
        assert!(result.entries.is_empty());
    }

    #[test]
    fn ext_list_trims_dots_and_drops_empties() {
        assert_eq!(
            video_ext_list(vec![
                ".mkv".to_string(),
                "MP4".to_string(),
                ".".to_string(),
                String::new()
            ]),
            vec!["mkv".to_string(), "MP4".to_string()]
        );
    }

    #[test]
    fn disk_full_errors_are_recognized_but_other_errors_are_not() {
        assert!(is_disk_full_error("No space left on device (os error 28)"));
        assert!(is_disk_full_error("there is not enough space on the disk"));
        assert!(is_disk_full_error("OS error 112"));
        assert!(!is_disk_full_error("timed out waiting for peers"));
        assert!(!is_disk_full_error("torrent not found"));
    }
}

#[tauri::command]
async fn read_file_bytes(path: String) -> Result<Vec<u8>, String> {
    let file_path = std::path::Path::new(&path);
    let is_torrent = file_path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("torrent"));
    if !is_torrent {
        return Err("Ожидался файл с расширением .torrent".to_string());
    }

    const MAX_TORRENT_BYTES: u64 = 64 * 1024 * 1024;
    let metadata = tokio::fs::metadata(file_path)
        .await
        .map_err(|e| format!("metadata: {e:#}"))?;
    if !metadata.is_file() {
        return Err("Указанный путь не является файлом".to_string());
    }
    if metadata.len() > MAX_TORRENT_BYTES {
        return Err("Файл торрента слишком большой".to_string());
    }

    tokio::fs::read(file_path)
        .await
        .map_err(|e| format!("read: {e:#}"))
}

#[tauri::command]
fn list_system_fonts() -> Result<Vec<String>, String> {
    #[cfg(windows)]
    {
        use std::collections::HashSet;
        use windows::Win32::Foundation::LPARAM;
        use windows::Win32::Graphics::Gdi::{
            EnumFontFamiliesExW, GetDC, ReleaseDC, DEFAULT_CHARSET, LOGFONTW, TEXTMETRICW,
        };

        unsafe extern "system" fn collect_family(
            lplf: *const LOGFONTW,
            _lptm: *const TEXTMETRICW,
            _font_type: u32,
            lparam: LPARAM,
        ) -> i32 {
            let set = &mut *(lparam.0 as *mut HashSet<String>);
            if !lplf.is_null() {
                let lf = &*lplf;
                let len = lf
                    .lfFaceName
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(lf.lfFaceName.len());
                let name = String::from_utf16_lossy(&lf.lfFaceName[..len]);
                let name = name.trim();
                if !name.is_empty() {
                    set.insert(name.to_string());
                }
            }
            1
        }

        let mut families: HashSet<String> = HashSet::new();
        let hdc = unsafe { GetDC(None) };
        if !hdc.is_invalid() {
            let mut logfont: LOGFONTW = Default::default();
            logfont.lfCharSet = DEFAULT_CHARSET;
            let set_ptr = &raw mut families;
            unsafe {
                EnumFontFamiliesExW(
                    hdc,
                    &raw const logfont,
                    Some(collect_family),
                    LPARAM(set_ptr as isize),
                    0,
                );
                ReleaseDC(None, hdc);
            }
        }

        for hive in [
            winreg::enums::HKEY_LOCAL_MACHINE,
            winreg::enums::HKEY_CURRENT_USER,
        ] {
            let root = winreg::RegKey::predef(hive);
            if let Ok(fonts_key) =
                root.open_subkey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts")
            {
                for (name, _) in fonts_key.enum_values().filter_map(Result::ok) {
                    let family = name.split(" (").next().unwrap_or(&name).trim().to_string();
                    if !family.is_empty() {
                        families.insert(family);
                    }
                }
            }
        }

        let mut list: Vec<String> = families.into_iter().collect();
        list.sort_by_key(|a| a.to_lowercase());
        Ok(list)
    }
    #[cfg(not(windows))]
    {
        Ok(vec![
            "Arial".to_string(),
            "Segoe UI".to_string(),
            "MS Sans Serif".to_string(),
        ])
    }
}

#[tauri::command]
async fn scan_video_folder(
    app_handle: tauri::AppHandle,
    path: String,
    extensions: Vec<String>,
    threads: Option<usize>,
) -> Result<Vec<VideoFileEntry>, String> {
    let ext_list = video_ext_list(extensions);
    let threads = threads.unwrap_or(0);
    let result = tokio::task::spawn_blocking(move || {
        file_index::FileIndexer::retry_scan_blocking(|| {
            walk_video_folder(&path, &ext_list, threads, &|walked| {
                let _ = app_handle.emit(
                    "folder-scan-progress",
                    serde_json::json!({
                        "path": path,
                        "current": walked,
                        "total": 0,
                    }),
                );
            })
        })
    })
    .await
    .map_err(|e| format!("scan task failed: {e}"))??;

    Ok(result.entries)
}

/// Scans every saved folder inside one blocking task: one IPC roundtrip
/// instead of N racing walks. Folders are walked sequentially; a
/// `folder-scan-progress` event with `done: true` marks each finished folder
/// so the UI can advance a per-folder bar. A folder that stays busy past the
/// retries still resolves with empty entries instead of failing the batch.
#[tauri::command]
async fn scan_video_folders(
    app_handle: tauri::AppHandle,
    paths: Vec<String>,
    extensions: Vec<String>,
    threads: Option<usize>,
) -> Result<Vec<FolderScanResult>, String> {
    let ext_list = video_ext_list(extensions);
    let threads = threads.unwrap_or(0);
    tokio::task::spawn_blocking(move || {
        let started = std::time::Instant::now();
        let mut out = Vec::with_capacity(paths.len());
        for root in &paths {
            match file_index::FileIndexer::retry_scan_blocking(|| {
                walk_video_folder(root, &ext_list, threads, &|walked| {
                    let _ = app_handle.emit(
                        "folder-scan-progress",
                        serde_json::json!({
                            "path": root,
                            "current": walked,
                            "total": 0,
                        }),
                    );
                })
            }) {
                Ok(result) => {
                    let _ = app_handle.emit(
                        "folder-scan-progress",
                        serde_json::json!({
                            "path": root,
                            "current": result.entries.len(),
                            "total": result.entries.len(),
                            "done": true,
                        }),
                    );
                    out.push(result);
                }
                Err(busy) => {
                    tracing::error!(
                        "scan_video_folders: giving up on {root} after retries: {busy}"
                    );
                    out.push(FolderScanResult {
                        path: root.clone(),
                        entries: Vec::new(),
                        skipped: 0,
                    });
                }
            }
        }
        tracing::info!(
            folders = out.len(),
            files = out.iter().map(|folder| folder.entries.len()).sum::<usize>(),
            elapsed_ms = started.elapsed().as_millis(),
            "scan_video_folders done"
        );
        Ok(out)
    })
    .await
    .map_err(|e| format!("scan task failed: {e}"))?
}

/// One-pass variant of [`scan_video_folders`]: the same walk fills the
/// in-memory index, and the index is persisted only when the file set actually
/// changed. The Player tab uses it so a startup scan no longer walks every
/// root twice.
#[tauri::command]
async fn scan_video_folders_indexed(
    app_handle: tauri::AppHandle,
    paths: Vec<String>,
    extensions: Vec<String>,
    threads: Option<usize>,
    merge: Option<bool>,
    indexer: tauri::State<'_, file_index::FileIndexer>,
) -> Result<Vec<FolderScanResult>, String> {
    let ext_list = video_ext_list(extensions);
    let threads = threads.unwrap_or(0);
    let merge = merge.unwrap_or(false);
    let index_loaded = if indexer.is_empty().await {
        match load_persisted_file_index(&app_handle).await {
            Ok(entries) => {
                indexer.replace_entries(entries).await;
                true
            }
            Err(error) => {
                tracing::warn!("scan_video_folders_indexed: loading saved index: {error}");
                false
            }
        }
    } else {
        true
    };
    let walker = app_handle.clone();
    let (out, entries, complete) =
        tokio::task::spawn_blocking(move || {
            let started = std::time::Instant::now();
            let mut out = Vec::with_capacity(paths.len());
            let mut entries = Vec::new();
            let mut complete = true;
            for root in &paths {
                match file_index::FileIndexer::retry_scan_blocking(|| {
                    walk_video_folder(root, &ext_list, threads, &|walked| {
                        let _ = walker.emit(
                            "folder-scan-progress",
                            serde_json::json!({
                                "path": root,
                                "current": walked,
                                "total": 0,
                            }),
                        );
                    })
                }) {
                    Ok(result) => {
                        let _ = walker.emit(
                            "folder-scan-progress",
                            serde_json::json!({
                                "path": root,
                                "current": result.entries.len(),
                                "total": result.entries.len(),
                                "done": true,
                            }),
                        );
                        entries.extend(result.entries.iter().map(|entry| {
                            file_index::FileEntry::new(entry.path.clone(), entry.size)
                        }));
                        out.push(result);
                    }
                    Err(busy) => {
                        complete = false;
                        tracing::error!(
                            "scan_video_folders_indexed: giving up on {root} after retries: {busy}"
                        );
                        out.push(FolderScanResult {
                            path: root.clone(),
                            entries: Vec::new(),
                            skipped: 0,
                        });
                    }
                }
            }
            tracing::info!(
                folders = out.len(),
                files = entries.len(),
                elapsed_ms = started.elapsed().as_millis(),
                "scan_video_folders_indexed done"
            );
            Ok::<_, String>((out, entries, complete))
        })
        .await
        .map_err(|e| format!("scan task failed: {e}"))??;

    if complete {
        if merge {
            let appended = entries.clone();
            let changed = indexer.append_entries(entries).await;
            if changed {
                if let Err(error) = persist_file_index_paths(&app_handle, &appended, &[]).await {
                    tracing::warn!("scan_video_folders_indexed: index persisted later: {error}");
                }
            }
        } else if let Some(diff) = indexer.replace_entries_with_diff(entries).await {
            let persisted = if index_loaded {
                persist_file_index_paths(&app_handle, &diff.upserts, &diff.removals).await
            } else {
                persist_file_index(&app_handle, indexer.inner()).await
            };
            if let Err(error) = persisted {
                tracing::warn!("scan_video_folders_indexed: index persisted later: {error}");
            }
        }
    } else {
        tracing::warn!(
            "scan_video_folders_indexed: keeping previous index because a root stayed busy"
        );
    }
    Ok(out)
}

fn sidecar_stem_matches(file_stem: &str, video_stem: &str) -> bool {
    let file = file_stem.to_lowercase();
    let video = video_stem.to_lowercase();
    if file == video {
        return true;
    }
    match file.strip_prefix(&video) {
        Some(rest) => {
            rest.starts_with('.')
                || rest.starts_with(' ')
                || rest.starts_with('-')
                || rest.starts_with('_')
        }
        None => false,
    }
}

fn sidecar_extensions(values: &[String]) -> HashSet<String> {
    values
        .iter()
        .map(|value| value.trim().trim_start_matches('.').to_lowercase())
        .filter(|value| !value.is_empty())
        .collect()
}

#[tauri::command]
async fn scan_sidecar_tracks(
    path: String,
    audio_extensions: Vec<String>,
    subtitle_extensions: Vec<String>,
    subfolders: bool,
) -> Result<Vec<SidecarTrack>, String> {
    tokio::task::spawn_blocking(move || {
        let video = std::path::Path::new(&path);
        if !video.is_file() {
            return Err("video file not found".to_string());
        }
        let video_stem = video
            .file_stem()
            .ok_or_else(|| "invalid video file name".to_string())?
            .to_string_lossy()
            .to_string();
        let root = video
            .parent()
            .ok_or_else(|| "invalid video path".to_string())?;
        let audio = sidecar_extensions(&audio_extensions);
        let subtitles = sidecar_extensions(&subtitle_extensions);
        let mut tracks = Vec::new();
        let mut stack = vec![(root.to_path_buf(), 0usize)];
        while let Some((dir, depth)) = stack.pop() {
            let entries = match std::fs::read_dir(&dir) {
                Ok(entries) => entries,
                Err(error) => {
                    tracing::warn!(
                        "scan_sidecar_tracks: skipping unreadable dir {}: {error}",
                        dir.to_string_lossy()
                    );
                    continue;
                }
            };
            for entry in entries.flatten() {
                let file_type = match entry.file_type() {
                    Ok(file_type) => file_type,
                    Err(_) => continue,
                };
                let entry_path = entry.path();
                if file_type.is_dir() {
                    if subfolders
                        && depth < 2
                        && !entry.file_name().to_string_lossy().starts_with('.')
                    {
                        stack.push((entry_path, depth + 1));
                    }
                    continue;
                }
                if !file_type.is_file() {
                    continue;
                }
                let name = entry.file_name().to_string_lossy().to_string();
                let extension = entry_path
                    .extension()
                    .map(|value| value.to_string_lossy().to_lowercase())
                    .unwrap_or_default();
                let kind = if subtitles.contains(&extension) {
                    "sub"
                } else if audio.contains(&extension) {
                    "audio"
                } else {
                    continue;
                };
                let stem = entry_path
                    .file_stem()
                    .map(|value| value.to_string_lossy().to_string())
                    .unwrap_or_default();
                if !sidecar_stem_matches(&stem, &video_stem) {
                    continue;
                }
                tracks.push(SidecarTrack {
                    path: entry_path.to_string_lossy().to_string(),
                    name,
                    kind: kind.to_string(),
                });
                if tracks.len() >= 512 {
                    tracks.sort_by(|left, right| left.path.cmp(&right.path));
                    return Ok(tracks);
                }
            }
        }
        tracks.sort_by(|left, right| left.path.cmp(&right.path));
        Ok(tracks)
    })
    .await
    .map_err(|error| format!("scan task failed: {error}"))?
}

#[tauri::command]
fn open_magnet(app: tauri::AppHandle, magnet: String) -> Result<(), String> {
    let value = magnet.trim();
    if !value.starts_with("magnet:?") || !value.contains("xt=urn:btih:") {
        return Err("invalid magnet link".to_string());
    }
    app.opener()
        .open_url(value, None::<&str>)
        .map_err(|error| format!("open magnet failed: {error}"))
}

#[tauri::command]
async fn scan_extra_files(path: String) -> Result<Vec<VideoFileEntry>, String> {
    let entries = tokio::task::spawn_blocking(move || {
        file_index::FileIndexer::retry_scan_blocking(|| {
            let mut entries = Vec::with_capacity(64);
            let mut skipped: u64 = 0;
            for entry in jwalk::WalkDir::new(&path)
                .follow_links(false)
                .skip_hidden(true)
            {
                let entry = match entry {
                    Ok(entry) => entry,
                    Err(error) if error.is_busy() => return Err(format!("scan error: {error}")),
                    Err(error) => {
                        skipped += 1;
                        tracing::warn!("scan_extra_files: skipping unreadable entry: {error}");
                        continue;
                    }
                };
                if entry.file_type().is_dir() {
                    continue;
                }
                let file_path = entry.path();
                let name = file_path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string();
                let lower = name.to_lowercase();
                if !lower.contains("_upscaled") && !lower.contains("_converted") {
                    continue;
                }
                let size = match std::fs::metadata(&file_path) {
                    Ok(meta) => meta.len(),
                    Err(error) => {
                        skipped += 1;
                        tracing::warn!(
                            "scan_extra_files: skipping unreadable file {}: {error}",
                            file_path.to_string_lossy()
                        );
                        continue;
                    }
                };
                entries.push(VideoFileEntry {
                    path: file_path.to_string_lossy().to_string(),
                    name,
                    size,
                });
            }
            if skipped > 0 {
                tracing::warn!("scan_extra_files: skipped {skipped} unreadable entries in {path}");
            }
            Ok(entries)
        })
    })
    .await
    .map_err(|e| format!("scan task failed: {e}"))??;
    Ok(entries)
}

#[tauri::command]
async fn set_global_speed_limits(
    download_bps: Option<u32>,
    upload_bps: Option<u32>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    backend_manager(&manager).await?.set_global_limits(
        download_bps.and_then(NonZeroU32::new),
        upload_bps.and_then(NonZeroU32::new),
    );
    Ok(())
}

#[tauri::command]
async fn get_running_torrent_files(
    id: usize,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<Vec<TorrentFileInfo>, String> {
    backend_manager(&manager)
        .await?
        .get_running_torrent_files(id)
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TorrentFilesBatchEntry {
    pub id: usize,
    pub files: Option<Vec<TorrentFileInfo>>,
    pub error: Option<String>,
}

#[tauri::command]
async fn get_running_torrent_files_batch(
    ids: Vec<usize>,
    lite: Option<bool>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<Vec<TorrentFilesBatchEntry>, String> {
    let lite = lite.unwrap_or(false);
    backend_manager(&manager).await.map(|manager| {
        ids.into_iter()
            .map(|id| {
                let files = if lite {
                    manager.get_running_torrent_files_lite(id)
                } else {
                    manager.get_running_torrent_files(id)
                };
                match files {
                    Ok(files) => TorrentFilesBatchEntry {
                        id,
                        files: Some(files),
                        error: None,
                    },
                    Err(error) => TorrentFilesBatchEntry {
                        id,
                        files: None,
                        error: Some(error),
                    },
                }
            })
            .collect()
    })
}

#[tauri::command]
async fn save_session_config(
    config: torrent::SessionConfig,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    backend_manager(&manager).await?.save_session_config(config)
}

#[tauri::command]
async fn torrent_listen_port(
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<Option<u16>, String> {
    Ok(backend_manager(&manager).await?.listen_port())
}

#[tauri::command]
async fn set_torrent_download_order(
    id: usize,
    file_indices: Vec<usize>,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    backend_manager(&manager)
        .await?
        .set_torrent_download_order(id, file_indices, info_hash)
        .await
}

#[tauri::command]
async fn update_torrent_only_files(
    id: usize,
    only_files: Vec<usize>,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    backend_manager(&manager)
        .await?
        .update_torrent_only_files(id, only_files, info_hash)
        .await
}

#[tauri::command]
async fn set_file_priority(
    id: usize,
    file_indices: Vec<usize>,
    priority: String,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    let priority_enum = match priority.as_str() {
        "do_not_download" => FilePriority::DoNotDownload,
        "normal" => FilePriority::Normal,
        _ => return Err("Invalid priority. Use: do_not_download, normal".to_string()),
    };
    backend_manager(&manager)
        .await?
        .set_file_priority(id, file_indices, priority_enum, info_hash)
        .await
}

#[tauri::command]
async fn redownload_file(
    id: usize,
    file_index: usize,
    info_hash: String,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<usize, String> {
    backend_manager(&manager)
        .await?
        .redownload_file(id, file_index, info_hash)
        .await
}

#[tauri::command]
async fn start_watching_folders(
    watcher: tauri::State<'_, std::sync::Mutex<watcher::FolderWatcher>>,
    app_handle: tauri::AppHandle,
    folders: Vec<String>,
    saved_folders: Option<Vec<String>>,
    debounce_ms: Option<u64>,
) -> Result<(), String> {
    let mut watcher = watcher.lock().map_err(|e| format!("lock: {e}"))?;
    watcher.start(app_handle, folders, debounce_ms)?;
    watcher.set_saved_roots(saved_folders.unwrap_or_default());
    Ok(())
}

#[tauri::command]
async fn stop_watching_folders(
    watcher: tauri::State<'_, std::sync::Mutex<watcher::FolderWatcher>>,
) -> Result<(), String> {
    watcher.lock().map_err(|e| format!("lock: {e}"))?.stop();
    Ok(())
}

#[tauri::command]
async fn set_sequential_download(
    id: usize,
    enabled: bool,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    backend_manager(&manager)
        .await?
        .set_sequential_download(id, enabled, info_hash)
        .await
}

#[tauri::command]
async fn recheck_torrent(
    id: usize,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<TorrentCheckResult, String> {
    backend_manager(&manager)
        .await?
        .recheck_torrent(id, info_hash)
}

#[tauri::command]
async fn recheck_paused_torrent(
    id: usize,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<TorrentResumeResult, String> {
    backend_manager(&manager)
        .await?
        .recheck_paused_torrent(id, info_hash)
        .await
        .map_err(|e| format!("{e:#}"))
}
#[tauri::command]
async fn get_torrent_diagnostics(
    id: usize,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<TorrentDiagnostics, String> {
    backend_manager(&manager)
        .await?
        .torrent_diagnostics(id, info_hash)
}

#[tauri::command]
async fn set_torrent_limits(
    id: usize,
    limits: TorrentLimits,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    backend_manager(&manager)
        .await?
        .set_torrent_limits(id, limits, info_hash)
        .await
}

#[tauri::command]
async fn set_torrent_source(
    id: usize,
    source: String,
    url: String,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    let backend = backend_manager(&manager).await?;
    tokio::task::spawn_blocking(move || {
        backend.set_torrent_source(id, info_hash.as_deref(), source, url)
    })
    .await
    .map_err(|error| format!("source task failed: {error}"))?
}

#[tauri::command]
async fn get_torrent_source(
    id: usize,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<Option<torrent::TorrentOrigin>, String> {
    let backend = backend_manager(&manager).await?;
    tokio::task::spawn_blocking(move || backend.get_torrent_source(id, info_hash.as_deref()))
        .await
        .map_err(|error| format!("source task failed: {error}"))?
}

#[tauri::command]
async fn set_torrent_alias(
    id: usize,
    alias: Option<String>,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    let backend = backend_manager(&manager).await?;
    backend
        .rename_torrent(id, info_hash.as_deref(), alias)
        .await
}

#[tauri::command]
async fn export_torrent_file(
    id: usize,
    out_path: String,
    info_hash: Option<String>,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<String, String> {
    let backend = backend_manager(&manager).await?;
    tokio::task::spawn_blocking(move || {
        backend.export_torrent_file(id, info_hash.as_deref(), out_path)
    })
    .await
    .map_err(|error| format!("export task failed: {error}"))?
}

#[tauri::command]
async fn get_dht_stats(
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<Option<torrent::DhtStatus>, String> {
    Ok(backend_manager(&manager).await?.dht_status())
}

#[tauri::command]
async fn add_torrent_tracker(
    id: usize,
    tracker: String,
    info_hash: String,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    backend_manager(&manager)
        .await?
        .add_torrent_tracker(id, tracker, info_hash)
        .await
}

#[tauri::command]
async fn remove_torrent_tracker(
    id: usize,
    tracker: String,
    info_hash: String,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<(), String> {
    backend_manager(&manager)
        .await?
        .remove_torrent_tracker(id, tracker, info_hash)
        .await
}

#[tauri::command]
async fn get_torrent_limits(
    id: usize,
    manager: tauri::State<'_, TorrentBackend>,
) -> Result<TorrentLimits, String> {
    Ok(backend_manager(&manager).await?.get_torrent_limits(id))
}

async fn load_persisted_file_index(
    app_handle: &tauri::AppHandle,
) -> Result<Vec<file_index::FileEntry>, String> {
    let app = app_handle.clone();
    tokio::task::spawn_blocking(move || {
        let connection = app_db::open_database(&app)?;
        let mut statement = connection
            .prepare(
                "SELECT id, subtitle, metadata_json FROM unified_index
                 WHERE scope = 'player' AND kind = 'local_file'",
            )
            .map_err(|error| format!("load file index query: {error}"))?;
        let rows = statement
            .query_map([], |row| {
                let id: String = row.get(0)?;
                let subtitle: Option<String> = row.get(1)?;
                let metadata_text: String = row.get(2)?;
                let path = subtitle.or_else(|| id.strip_prefix("local:").map(str::to_string));
                let size = serde_json::from_str::<serde_json::Value>(&metadata_text)
                    .ok()
                    .and_then(|value| value.get("size").and_then(serde_json::Value::as_u64))
                    .unwrap_or(0);
                Ok(path.map(|path| file_index::FileEntry::new(path, size)))
            })
            .map_err(|error| format!("load file index rows: {error}"))?;
        let mut entries = Vec::new();
        for row in rows {
            if let Some(entry) = row.map_err(|error| format!("read file index row: {error}"))? {
                entries.push(entry);
            }
        }
        Ok(entries)
    })
    .await
    .map_err(|error| format!("load file index task failed: {error}"))?
}

async fn persist_file_index(
    app_handle: &tauri::AppHandle,
    indexer: &file_index::FileIndexer,
) -> Result<(), String> {
    let entries = indexer.snapshot().await;
    let unified_entries: Vec<_> = entries.iter().map(local_index_row).collect();
    let keep_ids: Vec<String> = unified_entries
        .iter()
        .map(|entry| entry.id.clone())
        .collect();
    // A single write guard and a single transaction for all chunks plus the
    // prune: an overlapping rebuild can neither interleave its own upserts
    // between ours and our prune (its fresh rows would be pruned away) nor
    // fail with `database is locked` while we hold the writer lock.
    let _write = app_db::lock_app_data_write_timeout(app_db::APP_DATA_WRITE_TIMEOUT)?;
    let connection = app_db::open_database(app_handle)?;
    let transaction = connection
        .unchecked_transaction()
        .map_err(|error| format!("persist file index transaction: {error}"))?;
    let now = app_db::now_seconds();
    for batch in unified_entries.chunks(5_000) {
        app_db::upsert_unified_index_batch(&transaction, batch, now)?;
    }
    let keep_set: HashSet<&str> = keep_ids.iter().map(String::as_str).collect();
    app_db::prune_unified_index_scope_inner(&transaction, "player", &keep_set)?;
    transaction
        .commit()
        .map_err(|error| format!("persist file index commit: {error}"))?;
    Ok(())
}

/// One row of the `player` scope of the unified index for a local video file.
fn local_index_row(entry: &file_index::FileEntry) -> app_db::UnifiedIndexEntryInput {
    app_db::UnifiedIndexEntryInput {
        id: format!("local:{}", entry.path),
        kind: "local_file".to_string(),
        scope: "player".to_string(),
        value: entry.name().to_string(),
        subtitle: Some(entry.path.to_string()),
        metadata: Some(serde_json::json!({ "size": entry.size })),
        bump_use: false,
    }
}

/// Writes only the paths one watcher batch touched: upserts for the fresh
/// entries plus deletes for the paths that are gone, in one transaction. The
/// full [`persist_file_index`] would rewrite every row of the scope for a
/// single finished download.
async fn persist_file_index_paths(
    app_handle: &tauri::AppHandle,
    entries: &[file_index::FileEntry],
    removals: &[String],
) -> Result<(), String> {
    if entries.is_empty() && removals.is_empty() {
        return Ok(());
    }
    let _write = app_db::lock_app_data_write_timeout(app_db::APP_DATA_WRITE_TIMEOUT)?;
    let connection = app_db::open_database(app_handle)?;
    let transaction = connection
        .unchecked_transaction()
        .map_err(|error| format!("persist path update transaction: {error}"))?;
    let rows: Vec<_> = entries.iter().map(local_index_row).collect();
    app_db::upsert_unified_index_batch(&transaction, &rows, app_db::now_seconds())?;
    let ids: Vec<String> = removals
        .iter()
        .map(|path| format!("local:{path}"))
        .collect();
    app_db::delete_unified_index_ids_inner(&transaction, &ids)?;
    transaction
        .commit()
        .map_err(|error| format!("persist path update commit: {error}"))?;
    Ok(())
}

/// Removes every indexed file under a saved root and deletes those rows.
#[tauri::command]
async fn remove_file_index_root(
    app_handle: tauri::AppHandle,
    root: String,
    indexer: tauri::State<'_, file_index::FileIndexer>,
) -> Result<(), String> {
    let removed = indexer.remove_root(&root).await;
    if removed.is_empty() {
        return Ok(());
    }
    persist_file_index_paths(&app_handle, &[], &removed).await
}

/// Point update for a watched folder: only the paths the watcher reported are
/// re-read, so one finished download no longer rescans its whole root. Returns
/// the entries that still exist, ready to patch into the caller's tree.
#[tauri::command]
async fn update_file_index_paths(
    app_handle: tauri::AppHandle,
    upserts: Vec<String>,
    removals: Vec<String>,
    extensions: Vec<String>,
    indexer: tauri::State<'_, file_index::FileIndexer>,
) -> Result<Vec<VideoFileEntry>, String> {
    if upserts.is_empty() {
        if removals.is_empty() {
            return Ok(Vec::new());
        }
        indexer.remove_paths(removals.clone()).await;
        persist_file_index_paths(&app_handle, &[], &removals).await?;
        return Ok(Vec::new());
    }
    let fresh = indexer
        .apply_paths(upserts.clone(), removals.clone(), extensions)
        .await;
    // An upsert that no longer exists on disk (or no longer matches an
    // extension) drops the row it may have left behind.
    let fresh_keys: HashSet<&str> = fresh.iter().map(|entry| entry.path.as_ref()).collect();
    let stale: Vec<String> = upserts
        .into_iter()
        .filter(|path| !fresh_keys.contains(path.as_str()))
        .collect();
    let mut db_removals = removals;
    db_removals.extend(stale);
    persist_file_index_paths(&app_handle, &fresh, &db_removals).await?;
    Ok(fresh
        .into_iter()
        .map(|entry| VideoFileEntry {
            name: entry.name().to_string(),
            path: entry.path.into_string(),
            size: entry.size,
        })
        .collect())
}

#[tauri::command]
async fn rebuild_file_index(
    app_handle: tauri::AppHandle,
    paths: Vec<String>,
    extensions: Vec<String>,
    threads: Option<usize>,
    indexer: tauri::State<'_, file_index::FileIndexer>,
) -> Result<(), String> {
    let started = std::time::Instant::now();
    indexer
        .rebuild(paths, extensions, threads.unwrap_or(0))
        .await?;
    persist_file_index(&app_handle, &indexer).await?;
    tracing::info!(
        elapsed_ms = started.elapsed().as_millis(),
        "rebuild_file_index done"
    );
    Ok(())
}

#[tauri::command]
async fn refresh_file_index(
    app_handle: tauri::AppHandle,
    paths: Vec<String>,
    extensions: Vec<String>,
    threads: Option<usize>,
    indexer: tauri::State<'_, file_index::FileIndexer>,
) -> Result<Vec<VideoFileEntry>, String> {
    let started = std::time::Instant::now();
    let entries = indexer
        .refresh(paths, extensions, threads.unwrap_or(0))
        .await?;
    persist_file_index(&app_handle, &indexer).await?;
    tracing::info!(
        entries = entries.len(),
        elapsed_ms = started.elapsed().as_millis(),
        "refresh_file_index done"
    );
    Ok(entries
        .into_iter()
        .map(|entry| VideoFileEntry {
            name: entry.name().to_string(),
            path: entry.path.into_string(),
            size: entry.size,
        })
        .collect())
}

#[tauri::command]
async fn search_file_index(
    query: String,
    extensions: Vec<String>,
    limit: usize,
    indexer: tauri::State<'_, file_index::FileIndexer>,
) -> Result<Vec<FileEntry>, String> {
    Ok(indexer.search(&query, &extensions, limit).await)
}

#[tauri::command]
async fn set_notification_settings(
    config: NotificationConfig,
    state: tauri::State<'_, std::sync::Mutex<NotificationConfig>>,
) -> Result<(), String> {
    let mut c = state.lock().map_err(|e| format!("{e}"))?;
    *c = config;
    drop(c);
    Ok(())
}

pub(crate) const WINDOW_CHROME_NAMESPACE: &str = "window";
pub(crate) const WINDOW_CHROME_KEY: &str = "chrome";

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
enum WindowEffect {
    #[default]
    None,
    Acrylic,
    Mica,
    Tabbed,
}

#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct WindowChrome {
    decorations: bool,
    effect: WindowEffect,
    rounded_corners: bool,
}

impl Default for WindowChrome {
    fn default() -> Self {
        Self {
            decorations: true,
            effect: WindowEffect::None,
            rounded_corners: false,
        }
    }
}

#[cfg(windows)]
fn apply_window_corner_preference(window: &tauri::WebviewWindow, rounded: bool) {
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DEFAULT, DWMWCP_DONOTROUND,
        DWM_WINDOW_CORNER_PREFERENCE,
    };

    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let preference = if rounded {
        DWMWCP_DEFAULT
    } else {
        DWMWCP_DONOTROUND
    };
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            std::ptr::from_ref(&preference).cast(),
            std::mem::size_of::<DWM_WINDOW_CORNER_PREFERENCE>() as u32,
        );
    }
}

#[cfg(not(windows))]
fn apply_window_corner_preference(_window: &tauri::WebviewWindow, _rounded: bool) {}

fn apply_window_effect(window: &tauri::WebviewWindow, effect: WindowEffect) -> Result<(), String> {
    use tauri::window::{Effect, EffectsBuilder};

    let config = match effect {
        WindowEffect::None => None,
        WindowEffect::Acrylic => Some(EffectsBuilder::new().effect(Effect::Acrylic).build()),
        WindowEffect::Mica => Some(EffectsBuilder::new().effect(Effect::Mica).build()),
        WindowEffect::Tabbed => Some(EffectsBuilder::new().effect(Effect::Tabbed).build()),
    };
    window
        .set_effects(config)
        .map_err(|error| format!("set window effect: {error}"))
}

fn apply_window_chrome(window: &tauri::WebviewWindow, chrome: &WindowChrome) -> Result<(), String> {
    window
        .set_decorations(chrome.decorations)
        .map_err(|error| format!("set window decorations: {error}"))?;
    apply_window_corner_preference(window, chrome.rounded_corners);
    apply_window_effect(window, chrome.effect)?;
    Ok(())
}

#[tauri::command]
fn set_window_chrome(
    window: tauri::WebviewWindow,
    decorations: bool,
    effect: WindowEffect,
    rounded_corners: bool,
) -> Result<(), String> {
    if window.label() != "main" {
        return Ok(());
    }
    let chrome = WindowChrome {
        decorations,
        effect,
        rounded_corners,
    };
    apply_window_chrome(&window, &chrome)?;
    if let Some(player_window) = window
        .app_handle()
        .get_webview_window(player::PLAYER_WINDOW_LABEL)
    {
        apply_window_chrome(&player_window, &chrome)?;
    }
    let payload =
        serde_json::to_string(&chrome).map_err(|error| format!("encode window chrome: {error}"))?;
    app_db::put_app_cache(
        window.app_handle().clone(),
        WINDOW_CHROME_NAMESPACE.to_string(),
        WINDOW_CHROME_KEY.to_string(),
        payload,
        None,
    )
}

/// Deletes temp files this app left behind. Replaces a synchronous sweep that
/// ran before the window became visible, which made boot depend on whatever
/// else was sitting in `%TEMP%`.
fn clean_stale_temp_files() {
    let Ok(entries) = std::fs::read_dir(std::env::temp_dir()) else {
        return;
    };
    for entry in entries.flatten() {
        if entry.file_name().to_string_lossy().starts_with("iluha_") {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
#[allow(clippy::too_many_lines)]
pub fn run() {
    startup::begin();
    let filter = tracing_subscriber::EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("iluhaanime=info,tauri=warn"));
    if let Err(error) = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false)
        .compact()
        .try_init()
    {
        eprintln!("unable to initialize tracing subscriber: {error}");
    }
    tracing::info!("starting iluhaAnime backend");
    startup::mark("tracing_init");

    setup::with_plugins(tauri::Builder::default())
        .setup(|app| {
            // Neither the temp sweep nor resolving the ffmpeg path has to
            // finish before the first window: both moved off the boot path.
            tauri::async_runtime::spawn_blocking(clean_stale_temp_files);
            startup::mark("temp_cleanup_scheduled");
            if let Ok(cache) = app.path().app_cache_dir() {
                tauri::async_runtime::spawn_blocking(move || {
                    if let Err(error) =
                        startup::cleanup_legacy_player_cache(&cache.join("player-thumbs"))
                    {
                        tracing::warn!("legacy player cache cleanup failed: {error}");
                    }
                });
            }

            let app_data = app.path().app_data_dir().unwrap_or_else(|e| {
                eprintln!("Failed to get app data dir: {e}");
                std::path::PathBuf::from(".")
            });
            if let Err(error) = app_db::open_database(app.handle()) {
                tracing::error!("unable to initialize shared app database: {error}");
            }
            startup::mark("db_open");
            let optimize_handle = app.handle().clone();
            tauri::async_runtime::spawn_blocking(move || {
                if let Err(error) = app_db::optimize_unified_index(optimize_handle) {
                    tracing::warn!("unified index optimize at startup: {error}");
                }
            });
            startup::mark("db_optimize_scheduled");

            let chrome = app_db::read_cached_payload(
                app.handle(),
                WINDOW_CHROME_NAMESPACE,
                WINDOW_CHROME_KEY,
            )
            .ok()
            .flatten()
            .and_then(|payload| serde_json::from_str::<WindowChrome>(&payload).ok())
            .unwrap_or_default();
            if let Some(window) = app.get_webview_window("main") {
                if let Err(error) = apply_window_chrome(&window, &chrome) {
                    tracing::warn!("unable to apply window chrome: {error}");
                }
                let _ = window.show();
                let _ = window.set_focus();
            }
            startup::mark("window_visible");

            setup::install_tray(app.handle());
            startup::mark("tray");

            if let Some(window) = app.get_webview_window("main") {
                let app_handle = app.handle().clone();
                window.on_window_event(move |event| {
                    if matches!(event, WindowEvent::Destroyed) {
                        app_handle.exit(0);
                    }
                });
            }

            let handle = app.handle().clone();
            handle.manage(std::sync::Mutex::new(NotificationConfig::default()));
            handle.manage(CancelFlag::new());
            handle.manage(ActiveChildren::new());
            auth::init_keyring_service(app.handle());
            handle.manage(progress::StreamRegistry::new());
            handle.manage(std::sync::Mutex::new(watcher::FolderWatcher::new()));
            handle.manage(file_index::FileIndexer::new());
            handle.manage(game::GameHost::default());
            handle.manage(player::PlayerHost::default());
            handle.manage(discord::DiscordPresence::start());
            player::state::attach(app.handle());
            startup::mark("state_ready");
            // The player window is not warmed at startup: a hidden WebView2
            // window costs ~160 MB with nothing playing. The player tab warms
            // it on entry (`usePlayerPrewarm`), which is where local playback
            // starts, and the catalog modal warms it before an episode click.
            // Leaving the player tab releases an unused prewarmed window.
            #[cfg(debug_assertions)]
            match std::env::var("ILUHA_OPEN_FILE") {
                Ok(path) => {
                    tracing::info!("dev player trigger armed for {path}");
                    let bench = player::bench::BenchConfig::from_env().map(|mut config| {
                        if config.files.is_empty() {
                            config.files = vec![path.clone()];
                        }
                        config
                    });
                    let trigger_handle = handle.clone();
                    tauri::async_runtime::spawn(async move {
                        let trigger_start = std::time::Instant::now();
                        tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
                        if let Err(error) = player::player_open(
                            trigger_handle.clone(),
                            vec![path],
                            None,
                            None,
                            None,
                            None,
                        )
                        .await
                        {
                            tracing::warn!("dev player trigger failed: {error}");
                            return;
                        }
                        if let Some(config) = bench {
                            player::bench::run(trigger_handle, config, trigger_start).await;
                        }
                    });
                }
                Err(error) => tracing::debug!("dev player trigger not armed: {error}"),
            }
            #[cfg(not(debug_assertions))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                if !startup::is_e2e_profile(&app.config().identifier) {
                    if let Err(error) = app.deep_link().register(deeplink::SCHEME) {
                        tracing::warn!("deep-link register failed: {error:#}");
                    }
                }
            }
            handle.manage(deeplink::PendingLinks(std::sync::Mutex::new(
                deeplink::extract_deep_link_urls(std::env::args()),
            )));

            handle.manage(TorrentBackend {
                cell: tokio::sync::OnceCell::new(),
                notify: tokio::sync::Notify::new(),
            });
            tauri::async_runtime::spawn(async move {
                let manager =
                    match TorrentManager::new(app_data).await {
                        Ok(m) => Arc::new(m),
                        Err(e) => {
                            let _ = handle.emit("show-notification", serde_json::json!({
                        "title": "Критическая ошибка",
                        "body": format!("Не удалось инициализировать торрент-сессию: {e}"),
                        "type": "error",
                    }));
                            handle
                                .state::<TorrentBackend>()
                                .cell
                                .set(Err(format!("{e:#}")))
                                .ok();
                            handle.state::<TorrentBackend>().notify.notify_one();
                            return;
                        }
                    };
                let app_clone = handle.clone();
                let mgr_clone = manager.clone();
                handle.state::<TorrentBackend>().cell.set(Ok(manager)).ok();
                handle.state::<TorrentBackend>().notify.notify_one();
                let limits_manager = Arc::clone(&mgr_clone);
                tokio::spawn(async move {
                    limits_manager.reapply_stored_limits().await;
                });
                tokio::spawn(async move {
                    let mut tick_state = TorrentTickState {
                        first_run: true,
                        ..Default::default()
                    };
                    loop {
                        tokio::time::sleep(tokio::time::Duration::from_secs(1)).await;
                        let tick = std::panic::AssertUnwindSafe(run_torrent_update_tick(
                            &app_clone,
                            &mgr_clone,
                            &mut tick_state,
                        ));
                        if tick.catch_unwind().await.is_err() {
                            tracing::error!("torrents-update tick panicked, continuing push loop");
                        }
                    }
                });
            });

            startup::mark("setup_done");
            startup::log_report();
            startup::flush(app.handle());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            startup::report_startup,
            cards::cards_bootstrap,
            cards::cards_shell,
            cards::cards_mark_seen,
            cards::packs::cards_packs,
            cards::packs::cards_prepare_packs,
            cards::packs::cards_ack_prepared_packs,
            cards::packs::cards_open_pack,
            cards::packs::cards_claim_pack_card,
            cards::collection::cards_collection,
            cards::collections::cards_collections,
            cards::collections::cards_anime_collection,
            cards::collections::cards_collection_roster,
            cards::collection::cards_stats,
            cards::collection::cards_unread,
            cards::collection::cards_dust,
            cards::collection::cards_card_variants,
            cards::collection::cards_set_card_variant,
            cards::collection::cards_card_favorite,
            cards::collection::cards_set_card_favorite,
            cards::collection::cards_reset_collection,
            cards::collection::cards_claim_gift,
            cards::collection::cards_create_gift,
            cards::collection::cards_gifts,
            cards::collection::cards_mark_gift_claimed,
            cards::collection::cards_delete_gift,
            cards::shop::cards_buy_pack,
            cards::grant::cards_grant_starter,
            cards::grant::cards_starter_status,
            daily::commands::daily_test_proxy,
            daily::commands::daily_game_bootstrap,
            daily::characters::daily_characters_play,
            daily::chronology::daily_chronology_play,
            daily::chronology::daily_chronology_covers,
            daily::characters::daily_characters_portrait,
            daily::characters::daily_characters_search_index,
            daily::commands::daily_game_search_index,
            daily::commands::daily_game_prepare,
            daily::commands::daily_game_prepare_op,
            daily::commands::daily_game_prepare_audio,
            daily::commands::daily_game_guess_op,
            daily::commands::daily_game_skip_op,
            daily::commands::daily_game_guess_audio,
            daily::commands::daily_game_skip_audio,
            daily::commands::daily_game_guess,
            daily::commands::daily_game_history,
            daily::commands::daily_game_reset,
            daily::commands::daily_game_reveal_frames,
            daily::commands::daily_game_skip,
            network::network_probe,
            netdiag::network_diagnose,
            scrapers::search_erairaws,
            scrapers::search_nyaa,
            scrapers::search_sukebei,
            scrapers::search_rutracker,
            scrapers::search_nekobt,
            scrapers::get_torrent_details,
            scrapers::get_torrent_poster,
            scrapers::clients::fetch_torrent_bytes,
            auth::rutracker_login,
            auth::rutracker_set_cookies,
            auth::rutracker_webview_login,
            auth::rutracker_finish_webview_login,
            auth::check_rutracker_session,
            auth::rutracker_logout,
            auth::rutracker_get_torrent_bytes,
            auth::rutracker_get_magnet,
            auth::erai_webview_login,
            auth::erai_finish_webview_login,
            auth::animelib_webview_login,
            auth::animelib_finish_webview_login,
            auth::asurascansmy_webview_login,
            auth::asurascansmy_finish_webview_login,
            auth::asurascansmy_check_session,
            auth::asurascansmy_logout,
            auth::erai_open_page,
            auth::check_erai_session,
            auth::erai_logout,
            auth::nekobt_set_api_key,
            auth::check_nekobt_session,
            auth::nekobt_logout,
            video::upscale_video,
            video::preview_upscale_frames,
            video::get_video_card,
            video::get_video_cache_stats,
            video::suggest_upscale_preset,
            video::estimate_upscale_time,
            realcugan::check_realcugan,
            realcugan::download_realcugan,
            realcugan::remove_realcugan,
            rife::check_rife,
            rife::download_rife,
            rife::remove_rife,
            video::convert_video,
            video::cancel_upscale,
            video::check_gpu_encoders,
            shaders::list_anime4k_shaders,
            shaders::default_anime4k_shaders,
            ffmpeg::check_ffprobe,
            ffmpeg::download_ffmpeg,
            ffmpeg::remove_ffmpeg,
            anilist::search_anilist,
            manga::manga_search,
            manga::manga_search_meta,
            manga::manga_catalog,
            manga::manga_catalog_filters,
            manga::manga_details,
            manga::manga_cached_details,
            manga::manga_reader_open,
            manga::manga_novel_open,
            manga::manga_novel_image,
            manga::manga_novel_position,
            manga::manga_page_fetch,
            manga::manga_page_cache_stats,
            manga::clear_manga_page_cache,
            manga::manga_cover_fetch,
            manga::manga_library,
            manga::manga_library_save,
            manga::manga_library_remove,
            manga::manga_library_favourite,
            manga::manga_status_create,
            manga::manga_status_manage,
            manga::manga_history_list,
            manga::manga_history_clear,
            manga::manga_read_keys,
            manga::manga_set_chapters_read,
            manga::manga_track_open,
            manga::manga_track_position,
            manga::manga_sources_list,
            manga::manga_source_enable,
            manga::manga_source_test_proxy,
            manga::manga_refresh_chapters,
            anilist::get_spotlight_page,
            anilist::get_anilist_filter_page,
            anilist::get_anilist_manga_overview,
            anilist::toggle_anilist_manga_favourite,
            anilist::search_anilist_by_studio,
            anilist::get_profile_recommendations,
            anilist::get_anime_recommendations,
            anilist::search_anilist_by_tag,
            anilist::search_anilist_by_genre,
            anilist::get_anime_by_id,
            anilist::get_anime_by_ids,
            anilist::get_anilist_cache_stats,
            anilist::get_anime_trailer,
            anilist::client::test_anilist_connection,
            tenrai::get_anime_stills,
            cards::gallery::cards_gallery,
            cards::gallery::cards_set_preferred_image,
            anilist::get_anilist_profile,
            anilist::get_anilist_following,
            anilist::anilist_login,
            anilist::check_anilist_auth,
            anilist::get_anilist_lists,
            anilist::get_anilist_statistics,
            anilist::get_anilist_custom_lists,
            anilist::get_anilist_friend_scores,
            anilist::anilist_avatar,
            anilist::anilist_logout,
            anilist::save_anilist_entry,
            anilist::delete_anilist_entry,
            anilist::toggle_favourite,
            anilist::get_favourites,
            anilist::get_favourite_overview,
            anilist::get_anilist_bootstrap,
            anilist::get_anilist_friend_bundle,
            anilist::toggle_favourite_staff,
            anilist::toggle_favourite_character,
            anilist::get_anime_characters,
            anilist::get_anime_full,
            anilist::get_anime_streaming_episodes,
            anilist::get_anime_staff,
            anilist::get_staff_characters,
            anilist::get_character_detail,
            anilist::get_anilist_activity,
            anilist::toggle_activity_like,
            anilist::get_anilist_notifications,
            anilist::get_anime_franchise,
            anilist::prefetch_anime_relations,
            anilist::cancel_anime_prefetch,
            anilist::sync_franchise_to_index,
            user_assets::import_user_image,
            user_assets::import_dither_image,
            user_assets::download_remote_image,
            user_assets::fetch_remote_image,
            user_assets::fetch_remote_images,
            news::commands::news_feed,
            news::commands::news_anime_link,
            user_assets::list_user_images,
            user_assets::get_remote_images_stats,
            user_assets::clear_remote_image_cache,
            user_assets::list_dither_image_meta,
            user_assets::get_user_image,
            user_assets::get_dither_images,
            user_assets::get_dither_image,
            user_assets::update_dither_image_data,
            user_assets::delete_dither_image,
            user_assets::delete_user_image,
            player::player_open,
            player::player_open_stream,
            player::player_prewarm,
            player::player_release_prewarm,
            player::player_take_pending_open,
            player::player_init,
            player::player_diagnostics,
            player::player_restart,
            player::player_destroy,
            player::player_close_window,
            player::player_load,
            player::player_append_files,
            player::player_insert_files,
            player::player_save_frame,
            player::player_command,
            player::player_set_property,
            player::player_set_readahead,
            player::player_get_property,
            player::player_loupe,
            player::player_loupe_bounds,
            player::player_playlist_entries,
            player::detect_episode_sections,
            player::cancel_episode_sections,
            player::prefetch_episode_sections,
            player::player_set_video_margin_ratio,
            player::player_shader_path,
            player::player_eof_mode,
            player::player_save_watch,
            player::player_load_watch,
            player::player_apply_file_state,
            player::player_apply_file_tracks,
            player::player_apply_batch,
            discord::commands::discord_presence_configure,
            discord::commands::discord_presence_set,
            discord::commands::discord_presence_clear,
            stream::kickassanime_test_connection,
            stream::kickassanime_search,
            stream::kickassanime_title,
            stream::kickassanime_episodes,
            stream::kickassanime_players,
            stream::kickassanime_stream_sources,
            stream::anime_lib_search,
            stream::animelib_account,
            stream::anime_lib_random,
            stream::anime_lib_constants,
            stream::anime_lib_episodes,
            stream::anime_lib_title,
            stream::anime_lib_players,
            stream::anime_lib_stream_sources,
            stream::anime_lib_watch_key,
            stream::animelib_token_save,
            stream::animelib_token_clear,
            stream::animelib_test_connection,
            stream::stream_warm,
            stream::prefs::stream_prefs_get,
            stream::prefs::stream_prefs_save,
            app_db::cache::get_app_cache,
            app_db::cache::put_app_cache,
            app_db::cache::delete_app_cache,
            app_db::stream_history::stream_history_record,
            app_db::stream_history::stream_history_recent,
            app_db::stream_history::stream_history_for_anime,
            app_db::stream_history::stream_history_progress,
            app_db::stream_history::stream_history_progress_many,
            app_db::stream_history::stream_history_clear,
            app_db::db::get_database_status,
            app_db::unified_index::upsert_unified_index,
            app_db::unified_index::clear_unified_index_scope,
            app_db::unified_index::delete_unified_index_entry,
            app_db::unified_index::prune_unified_index_scope,
            app_db::unified_index::optimize_unified_index,
            app_db::unified_index::record_unified_index_action,
            app_db::unified_index::record_unified_index_value_action,
            app_db::unified_index::list_learning_stats,
            app_db::unified_index::search_unified_index,
            scrapers::test_source_connection,
            emoji::emoji_list,
            reset::reset_sqlite_data,
            start_torrent_download,
            get_torrent_info,
            list_torrents,
            pause_torrent,
            resume_torrent,
            remove_torrent,
            recycle_player_folder_files,
            recycle_player_torrent_files,
            preview_player_torrent_move,
            move_player_torrent,
            list_partial_leftovers,
            clear_partial_leftovers,
            list_system_fonts,
            host_stats::get_host_stats,
            host_stats::ping,
            scan_video_folder,
            scan_video_folders,
            scan_video_folders_indexed,
            scan_extra_files,
            scan_sidecar_tracks,
            open_magnet,
            start_watching_folders,
            stop_watching_folders,
            set_global_speed_limits,
            get_running_torrent_files,
            get_running_torrent_files_batch,
            save_session_config,
            torrent_listen_port,
            update_torrent_only_files,
            set_torrent_download_order,
            set_file_priority,
            redownload_file,
            set_sequential_download,
            recheck_torrent,
            recheck_paused_torrent,
            get_torrent_diagnostics,
            set_torrent_limits,
            set_torrent_alias,
            set_torrent_source,
            get_torrent_source,
            export_torrent_file,
            get_dht_stats,
            get_torrent_limits,
            add_torrent_tracker,
            remove_torrent_tracker,
            get_torrent_info_from_file,
            start_torrent_download_from_file,
            create_torrent_from_folder,
            save_created_torrent,
            read_file_bytes,
            rebuild_file_index,
            refresh_file_index,
            update_file_index_paths,
            remove_file_index_root,
            set_notification_settings,
            toast::show_toast,
            set_window_chrome,
            screenshot::capture_screenshot,
            screenshot::import_screenshot,
            screenshot::save_screenshot,
            screenshot::copy_screenshot,
            screenshot::discard_screenshot,
            poster::save_poster_bytes,
            poster::save_cached_image,
            repro::collect_repro_bundle,
            search_file_index,
            game::game_start,
            game::game_tick,
            game::game_key,
            game::game_stop,
            game::roms::game_rom_list,
            game::roms::game_rom_read,
            game::roms::game_rom_import,
            game::roms::game_rom_delete,
            game::roms::game_platforms,
            game::store::game_store_list,
            game::store::game_store_install,
            deeplink::take_pending_deep_links,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                tracing::info!("shutting down iluhaAnime backend");
                let cancel = app_handle.state::<CancelFlag>();
                cancel.cancel();
                let children = app_handle.state::<ActiveChildren>();
                children.kill_all();
                if let Some(presence) = app_handle.try_state::<discord::DiscordPresence>() {
                    presence.shutdown();
                }
            }
        });
}
