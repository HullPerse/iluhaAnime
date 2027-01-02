use std::fs::{self, File, OpenOptions};

use anyhow::bail;

use crate::player_files::{file_in_root, recycle_files, FileFailure};
use crate::torrent::types::{PayloadMove, TorrentPayloadMoved};

use super::{
    is_safe_relative_path, is_valid_folder_name, part_file_path, resolve_payload_path,
    torrent_root_name, Arc, Context, FilePriority, HashSet, Ordering, Path, PathBuf, Result,
    TorrentManager, TorrentStatsState,
};

struct MovePlan {
    root: PathBuf,
    output_dir: PathBuf,
    destination: PathBuf,
    files: Vec<(PathBuf, PathBuf, u64, std::time::SystemTime)>,
}

impl TorrentManager {
    pub(crate) fn manages_player_file(&self, path: &Path) -> bool {
        self.session.with_torrents(|mut torrents| {
            Iterator::any(&mut torrents, |(id, handle)| {
                let Ok(root) = self
                    .player_save_dir(id)
                    .and_then(|path| Ok(path.canonicalize()?))
                else {
                    return false;
                };
                let Ok(relative) = path.strip_prefix(root) else {
                    return false;
                };
                let wanted = crate::watcher::normalize_key(relative);
                handle
                    .with_metadata(|meta| {
                        meta.file_infos.iter().any(|file| {
                            crate::watcher::normalize_key(&file.relative_filename) == wanted
                                || crate::watcher::normalize_key(&part_file_path(
                                    &file.relative_filename,
                                )) == wanted
                        })
                    })
                    .unwrap_or(false)
            })
        })
    }

    #[allow(clippy::too_many_lines)]
    pub(crate) async fn recycle_player_torrent_files(
        self: &Arc<Self>,
        id: usize,
        info_hash: &str,
        indices: Vec<usize>,
        extras: Vec<String>,
    ) -> Result<Vec<FileFailure>> {
        let lock = self.limit_locks.entry(id).or_default().clone();
        let _guard = lock.lock().await;
        self.verify_torrent(id, Some(info_hash))
            .map_err(anyhow::Error::msg)?;
        let handle = self.torrent_handle(id).context("torrent is unavailable")?;
        let save_dir = self.player_save_dir(id)?;
        let stats = handle.stats();
        let metadata = handle.with_metadata(Arc::clone)?;
        let previously_selected = handle.only_files();
        let previously_selected = previously_selected.as_deref();
        let manager = Arc::clone(self);
        let (mut targets, invalid) = tokio::task::spawn_blocking(move || -> Result<_> {
            let root = save_dir.canonicalize()?;
            let mut targets = Vec::new();
            let mut invalid = Vec::new();
            for index in indices {
                let Some(file) = metadata.file_infos.get(index) else {
                    invalid.push(FileFailure {
                        path: index.to_string(),
                        error: "unknown torrent file".into(),
                    });
                    continue;
                };
                let path = resolve_payload_path(&root.join(&file.relative_filename));
                let validated = if file.attrs.padding
                    || stats.file_progress.get(index).copied().unwrap_or(0) < file.len
                {
                    Err(anyhow::anyhow!("torrent file is not complete"))
                } else {
                    file_in_root(&root, &path)
                };
                match validated {
                    Ok(path) => targets.push((Some(index), path)),
                    Err(error) => invalid.push(FileFailure {
                        path: file.relative_filename.display().to_string(),
                        error: format!("{error:#}"),
                    }),
                }
            }
            for extra in extras {
                let path = Path::new(&extra);
                match file_in_root(&root, path) {
                    Ok(path)
                        if crate::player_files::is_extra_file(&path)
                            && !manager.manages_player_file(&path) =>
                    {
                        targets.push((None, path));
                    }
                    Ok(_) => invalid.push(FileFailure {
                        path: extra,
                        error: "not an extra file".into(),
                    }),
                    Err(error) => invalid.push(FileFailure {
                        path: extra,
                        error: format!("{error:#}"),
                    }),
                }
            }
            Ok((targets, invalid))
        })
        .await??;
        let mut seen = HashSet::new();
        targets.retain(|(_, path)| seen.insert(crate::watcher::normalize_key(path)));
        let to_exclude = targets
            .iter()
            .filter_map(|(index, _)| *index)
            .filter(|index| previously_selected.is_none_or(|selected| selected.contains(index)))
            .collect::<Vec<_>>();
        if !to_exclude.is_empty() {
            self.set_file_priority(
                id,
                to_exclude.clone(),
                FilePriority::DoNotDownload,
                Some(info_hash.into()),
            )
            .await
            .map_err(anyhow::Error::msg)?;
        }
        let paths = targets.iter().map(|(_, path)| path.clone()).collect();
        let mut failures = tokio::task::spawn_blocking(move || recycle_files(paths)).await?;
        let restore = targets
            .into_iter()
            .filter_map(|(index, path)| {
                let index = index?;
                (to_exclude.contains(&index)
                    && failures
                        .iter()
                        .any(|failure| path.as_os_str() == failure.path.as_str()))
                .then_some(index)
            })
            .collect::<Vec<_>>();
        self.files_cache.remove(&id);
        self.files_cache_at.remove(&id);
        self.invalidate_file_baseline(info_hash);
        if !restore.is_empty() {
            self.set_file_priority(id, restore, FilePriority::Normal, Some(info_hash.into()))
                .await
                .map_err(anyhow::Error::msg)?;
        }
        failures.extend(invalid);
        Ok(failures)
    }

    fn player_save_dir(&self, id: usize) -> Result<PathBuf> {
        self.registry
            .save_dirs
            .get(&id)
            .filter(|path| !path.is_empty())
            .map(|path| PathBuf::from(path.value()))
            .context("torrent save directory is unavailable")
    }

    pub(crate) fn player_queue_files(
        &self,
        id: usize,
        info_hash: &str,
        extensions: &[String],
    ) -> Result<std::collections::BTreeMap<usize, PathBuf>> {
        let handle = self.torrent_handle(id).context("torrent is unavailable")?;
        if handle.info_hash().as_string() != info_hash {
            bail!("torrent list is stale, refresh and retry");
        }
        let root = self.player_save_dir(id)?;
        let stats = handle.stats();
        if matches!(stats.state, TorrentStatsState::Initializing { .. }) {
            bail!("torrent files are still being checked");
        }
        handle.with_metadata(|meta| {
            meta.file_infos
                .iter()
                .enumerate()
                .filter_map(|(index, file)| {
                    if file.len == 0
                        || stats.file_progress.get(index).copied().unwrap_or(0) < file.len
                    {
                        return None;
                    }
                    let path = root.join(&file.relative_filename);
                    let row = crate::file_index::file_entry_at(path.to_str()?, extensions)?;
                    (row.size == file.len).then_some((index, path))
                })
                .collect()
        })
    }

    fn plan_player_move(&self, id: usize, info_hash: &str, folder: &Path) -> Result<MovePlan> {
        self.verify_torrent(id, Some(info_hash))
            .map_err(anyhow::Error::msg)?;
        let handle = self.torrent_handle(id).context("torrent is unavailable")?;
        if !handle.stats().finished {
            bail!("torrent must finish before moving it");
        }
        let save_dir = self.player_save_dir(id)?.canonicalize()?;
        let dest = folder.canonicalize()?;
        if !dest.is_dir() {
            bail!("destination is not a folder");
        }
        let metadata = handle.with_metadata(Arc::clone)?;
        let payload = metadata
            .file_infos
            .iter()
            .enumerate()
            .filter(|(_, file)| !file.attrs.padding)
            .collect::<Vec<_>>();
        let selected = handle.only_files();
        let common_root = torrent_root_name(&handle);
        let output_dir = if common_root.is_none() && payload.len() > 1 {
            let name = self
                .registry
                .aliases
                .get(info_hash)
                .map(|name| name.clone())
                .filter(|name| is_valid_folder_name(name))
                .or_else(|| handle.name().filter(|name| is_valid_folder_name(name)))
                .context("torrent does not have a valid Windows folder name")?;
            dest.join(name)
        } else {
            dest.clone()
        };
        let container = common_root
            .as_ref()
            .map_or_else(|| output_dir.clone(), |name| output_dir.join(name));
        if container != dest && container.try_exists()? {
            bail!("destination already exists: {}", container.display());
        }
        let mut files = Vec::new();
        let mut destinations = HashSet::new();
        for (index, file) in payload {
            let relative = &file.relative_filename;
            if !is_safe_relative_path(&relative.to_string_lossy())
                || !relative
                    .components()
                    .all(|part| part.as_os_str().to_str().is_some_and(is_valid_folder_name))
            {
                bail!("invalid torrent path: {}", relative.display());
            }
            let source = save_dir.join(relative);
            let target = output_dir.join(relative);
            if !destinations.insert(crate::watcher::normalize_key(&target))
                || target.try_exists()?
            {
                bail!("destination already exists: {}", target.display());
            }
            let source = match fs::symlink_metadata(&source) {
                Ok(_) => file_in_root(&save_dir, &source)?,
                Err(error)
                    if error.kind() == std::io::ErrorKind::NotFound
                        && selected
                            .as_ref()
                            .is_some_and(|files| !files.contains(&index)) =>
                {
                    continue
                }
                Err(error) => return Err(error.into()),
            };
            let metadata = source.metadata()?;
            if metadata.len() != file.len {
                bail!("torrent file has the wrong size: {}", source.display());
            }
            files.push((source, target, file.len, metadata.modified()?));
        }
        if files.is_empty() {
            bail!("there are no torrent files to move");
        }
        let visible = if container == dest && files.len() == 1 {
            &files[0].1
        } else {
            &container
        };
        let destination = folder.join(visible.strip_prefix(&dest)?);
        Ok(MovePlan {
            root: dest,
            output_dir,
            destination,
            files,
        })
    }

    pub(crate) fn preview_player_move(
        &self,
        id: usize,
        info_hash: &str,
        folder: &Path,
    ) -> Result<PathBuf> {
        Ok(self.plan_player_move(id, info_hash, folder)?.destination)
    }

    pub(crate) async fn move_player_torrent(
        self: &Arc<Self>,
        id: usize,
        info_hash: &str,
        folder: PathBuf,
        destination: PathBuf,
        remove: bool,
        on_ready: impl FnOnce(TorrentPayloadMoved),
    ) -> Result<()> {
        let lock = self.limit_locks.entry(id).or_default().clone();
        let _guard = lock.lock().await;
        let manager = Arc::clone(self);
        let hash = info_hash.to_owned();
        let plan = tokio::task::spawn_blocking(move || {
            let plan = manager.plan_player_move(id, &hash, &folder)?;
            if plan.destination != destination {
                bail!("the destination changed after confirmation");
            }
            copy_payload(&plan)?;
            Ok::<_, anyhow::Error>(plan)
        })
        .await??;

        let result = if remove {
            self.remove_torrent_locked(id, false).await
        } else {
            self.rebind_player_torrent(id, info_hash, &plan.output_dir)
                .await
        };
        if let Err(error) = result {
            bail!("destination files were copied and the originals were kept: {error:#}");
        }

        on_ready(TorrentPayloadMoved {
            id,
            info_hash: info_hash.to_owned(),
            detached: remove,
            files: plan
                .files
                .iter()
                .map(|(from, to, _, _)| PayloadMove {
                    from: from.clone(),
                    to: to.clone(),
                })
                .collect(),
        });
        tokio::task::spawn_blocking(move || {
            let mut failed = Vec::new();
            for (source, target, size, modified) in plan.files {
                let unchanged = fs::symlink_metadata(&source).is_ok_and(|file| {
                    file.is_file() && file.len() == size && file.modified().ok() == Some(modified)
                });
                if target.metadata().map_or(true, |file| file.len() != size)
                    || !unchanged
                    || fs::remove_file(&source).is_err()
                {
                    failed.push(source.display().to_string());
                }
            }
            if !failed.is_empty() {
                bail!(
                    "destination is ready, but these original files remain: {}",
                    failed.join(", ")
                );
            }
            Ok(())
        })
        .await?
    }

    async fn rebind_player_torrent(
        self: &Arc<Self>,
        id: usize,
        key: &str,
        dest: &Path,
    ) -> Result<()> {
        let handle = self.torrent_handle(id).context("torrent is unavailable")?;
        let save_dir = self.player_save_dir(id)?;
        let source = self
            .torrent_source(id)
            .context("torrent metadata is unavailable")?;
        let magnet = self
            .registry
            .magnet_links
            .get(&id)
            .map(|entry| entry.clone());
        let root = self.registry.root_names.get(key).map(|entry| entry.clone());
        let selection = handle.only_files();
        let limits = self.get_torrent_limits(id);
        let paused = self.torrent_is_paused(id);
        let sequential = self.sequential_torrents.contains(key);
        let priorities = self.file_priorities.get(key).map(|entry| entry.clone());
        let order = self.download_order.get(key).map(|entry| entry.clone());
        let _rewriting = self.rewrite_guard();
        self.session.delete(id.into(), false).await?;
        self.cleanup_detached_torrent(id, key);
        let add = |path: String| {
            let (source, magnet, root, selection) = (
                source.clone(),
                magnet.clone(),
                root.clone(),
                selection.clone(),
            );
            async move {
                self.readd_renamed_torrent(
                    id,
                    &source,
                    &path,
                    selection.as_deref(),
                    magnet.as_deref(),
                    limits,
                    paused,
                    root,
                )
                .await
            }
        };
        if let Err(error) = add(dest.to_string_lossy().into_owned()).await {
            add(save_dir.to_string_lossy().into_owned()).await.map_err(|restore| {
                anyhow::anyhow!("could not attach the new path ({error}) or restore the old one ({restore})")
            })?;
            self.save_torrent_state(key, limits, sequential, priorities, order);
            bail!("could not attach the new path: {error}");
        }
        self.save_torrent_state(key, limits, sequential, priorities, order);
        self.registry.save_save_dirs();
        self.registry.save_magnet_links();
        if self.player_save_dir(id)? != dest {
            bail!("the torrent is not attached to the previewed destination");
        }
        let handle = self
            .torrent_handle(id)
            .context("torrent is unavailable after moving")?;
        handle.wait_until_initialized().await?;
        Ok(())
    }
}

fn copy_payload(plan: &MovePlan) -> Result<()> {
    let root = &plan.root;
    let mut created = Vec::new();
    let mut dirs = Vec::new();
    let copied = plan
        .files
        .iter()
        .try_for_each(|(source, target, size, modified)| -> Result<()> {
            let parent = target.parent().context("destination parent is missing")?;
            let mut folder = root.clone();
            for component in parent.strip_prefix(root)?.components() {
                folder.push(component);
                if !dirs.contains(&folder) {
                    fs::create_dir(&folder)?;
                    dirs.push(folder.clone());
                }
                if !folder.canonicalize()?.starts_with(root) {
                    bail!("destination is outside the saved folder");
                }
            }
            if fs::hard_link(source, target).is_ok() {
                created.push(target);
                return Ok(());
            }
            copy_payload_file(source, target, *size, *modified)?;
            created.push(target);
            Ok(())
        });
    if copied.is_err() {
        for path in created {
            let _ = fs::remove_file(path);
        }
        for dir in dirs.into_iter().rev() {
            let _ = fs::remove_dir(dir);
        }
    }
    copied
}

fn copy_payload_file(
    source: &Path,
    target: &Path,
    size: u64,
    modified: std::time::SystemTime,
) -> Result<()> {
    static NEXT_TEMP: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let number = NEXT_TEMP.fetch_add(1, Ordering::Relaxed);
    let temp = target.with_file_name(format!(".iluha-moving-{}-{number}", std::process::id()));
    let mut input = File::open(source)?;
    let mut output = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp)?;
    let copied = (|| {
        if std::io::copy(&mut input, &mut output)? != size
            || input.metadata()?.modified()? != modified
        {
            bail!("torrent file changed during the move: {}", source.display());
        }
        output.set_modified(modified)?;
        output.sync_all()?;
        drop(output);
        publish_payload_file(&temp, target)?;
        Ok(())
    })();
    let _ = fs::remove_file(temp);
    copied
}

#[cfg(windows)]
fn publish_payload_file(temp: &Path, target: &Path) -> Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::{MoveFileExW, MOVE_FILE_FLAGS};

    let from = temp
        .as_os_str()
        .encode_wide()
        .chain([0])
        .collect::<Vec<_>>();
    let to = target
        .as_os_str()
        .encode_wide()
        .chain([0])
        .collect::<Vec<_>>();
    // SAFETY: both UTF-16 paths are terminated and live for the duration of the call.
    unsafe {
        MoveFileExW(
            PCWSTR(from.as_ptr()),
            PCWSTR(to.as_ptr()),
            MOVE_FILE_FLAGS(0),
        )?;
    }
    Ok(())
}

#[cfg(not(windows))]
fn publish_payload_file(temp: &Path, target: &Path) -> Result<()> {
    fs::hard_link(temp, target)?;
    Ok(())
}
