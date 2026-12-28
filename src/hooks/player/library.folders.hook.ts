import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCell } from "@hullperse/hp_utils/react";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useMemo, useRef, useState } from "react";

import { removeIndexedFolder } from "@/api/file.index.api";
import { usePlayerFolderSync } from "@/hooks/player/folder.sync.hook";
import { formatScanErrorDetail, showError, showErrorOnce } from "@/lib/core/ui/notification.utils";
import { fingerprint, folderTreesFromScan, scanWithProgress } from "@/lib/core/watchers/scan.utils";
import { tr } from "@/lib/locale/i18n.utils";
import { playerVisibility } from "@/lib/player/player.visibility.utils";
import { cacheAtoms, setFolderTrees } from "@/store/cache.store";
import { removeByFolderPath } from "@/store/category.store";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type { ScanType } from "@/types/player/player";

function reportScanError(error: Error, background: boolean): void {
  reportBackgroundError("folders.scan", error);

  if (!settingsAtoms.notifyScanErrors.get()) return;
  const title = tr("notification.scan.failed");
  const detail = formatScanErrorDetail(error);

  if (background) showErrorOnce("folders-scan", title, detail);
  else showError(title, detail);
}

export function usePlayerFolders() {
  const savedFolderPaths = useCell(settingsAtoms.savedFolderPaths);
  const videoExtensions = useCell(settingsAtoms.videoExtensions);
  const scanThreads = useCell(settingsAtoms.scanThreads);
  const snapshots = useCell(cacheAtoms.folderTrees);
  const folderTrees = useMemo<import("@/types/torrent/torrent").FolderNode[]>(
    () => snapshots.map(({ tree }) => tree),
    [snapshots],
  );
  const [scanProgress, setScanProgress] = useState<ScanType | null>(null);
  const [savedScanProgress, setSavedScanProgress] = useState<ScanType | null>(null);
  const scanned = useRef<string | null>(null);
  const opening = useRef<AbortController | null>(null);

  useEffect(() => () => opening.current?.abort(), []);

  useEffect(() => {
    const key = fingerprint(savedFolderPaths, videoExtensions);

    if (savedFolderPaths.length === 0 || scanned.current === key) {
      setSavedScanProgress(null);

      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const done = new Set<string>();
    const total = savedFolderPaths.length;
    setSavedScanProgress({ type: "library", current: 0, total });

    const scan = scanWithProgress({
      paths: savedFolderPaths,
      extensions: videoExtensions,
      threads: scanThreads,
      signal,
      onProgress: ({ path, done: finished }) => {
        if (!finished || !savedFolderPaths.includes(path) || done.has(path)) return;
        done.add(path);
        setSavedScanProgress({ type: "library", current: done.size, total });
      },
    });

    void scan
      .then(
        (results) => {
          if (signal.aborted) return;
          scanned.current = key;
          setFolderTrees(folderTreesFromScan(results).map((tree) => ({ path: tree.path, tree })));
          setSavedScanProgress(null);
        },
        (error: Error) => {
          if (signal.aborted) return;
          reportScanError(error, true);
          setSavedScanProgress(null);
        },
      )
      .catch((error: unknown) => reportBackgroundError("folders.scan.complete", error));

    return () => controller.abort();
  }, [savedFolderPaths, videoExtensions, scanThreads]);

  usePlayerFolderSync({ savedFolderPaths, videoExtensions, scanThreads });

  function updateRoots(paths: string[]): void {
    const previous = settingsAtoms.savedFolderPaths.get();

    if (scanned.current === fingerprint(previous, videoExtensions)) {
      scanned.current = fingerprint(paths, videoExtensions);
    }

    patchSettings({ savedFolderPaths: paths });
  }

  async function addFolder(signal: AbortSignal): Promise<void> {
    const folder = await open({ multiple: false, directory: true });

    if (!folder || signal.aborted) return;

    if (settingsAtoms.savedFolderPaths.get().includes(folder)) return;
    setScanProgress({ type: "folder", path: folder, walked: 0 });

    const results = await scanWithProgress({
      paths: [folder],
      extensions: videoExtensions,
      threads: scanThreads,
      signal,
      merge: true,
      onProgress: ({ path, done, current, total }) => {
        if (path !== folder || done || total > 0) return;
        setScanProgress((progress) => {
          if (progress?.type !== "folder" || current <= progress.walked) return progress;

          return { ...progress, walked: current };
        });
      },
    });

    if (signal.aborted) return;
    const tree = folderTreesFromScan(results)[0];

    if (!tree) return;
    const paths = settingsAtoms.savedFolderPaths.get();

    if (paths.includes(folder)) return;
    setFolderTrees([...cacheAtoms.folderTrees.get(), { path: tree.path, tree }]);
    updateRoots([...paths, folder]);
  }

  const openFolder = async (): Promise<void> => {
    if (opening.current) return;
    const controller = new AbortController();
    opening.current = controller;
    const [, error] = await attempt(addFolder(controller.signal));
    opening.current = null;

    if (controller.signal.aborted) return;
    setScanProgress(null);

    if (error) reportScanError(error, false);
  };

  const removeFolder = (path: string): void => {
    removeByFolderPath(path);
    playerVisibility.unhidePlayerFolder(path);
    playerVisibility.setPlayerFolderHeight(path, null);
    setFolderTrees(cacheAtoms.folderTrees.get().filter((entry) => entry.path !== path));
    updateRoots(settingsAtoms.savedFolderPaths.get().filter((root) => root !== path));
    void removeIndexedFolder(path).catch((error: unknown) => {
      reportBackgroundError("folders.index.remove", error);
    });
  };

  return {
    folderTrees,
    savedFolderPaths,
    scanProgress,
    activeScan: scanProgress ?? savedScanProgress,
    openFolder,
    removeFolder,
  };
}
