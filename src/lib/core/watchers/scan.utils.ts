import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { listen } from "@tauri-apps/api/event";

import { scanIndexedFolders } from "@/api/file.index.api";
import { buildTree } from "@/lib/player/player.tree.utils";
import type { FolderScanProgEvent, FolderScanResult } from "@/types/core/fs";
import type { IndexedFolderScan } from "@/types/core/watcher";
import type { FolderNode } from "@/types/torrent/torrent";

/** Keeps the progress subscription scoped to one scan and releases it on navigation. */
export async function scanWithProgress(scan: IndexedFolderScan): Promise<FolderScanResult[]> {
  const { paths, extensions, threads, signal, onProgress, merge } = scan;
  const [unlisten, listenError] = await attempt(
    listen<FolderScanProgEvent>("folder-scan-progress", ({ payload }) => {
      if (!signal.aborted) onProgress(payload);
    }),
  );

  if (listenError) reportBackgroundError("folders.scan.progress", listenError);
  const removeListener = () =>
    Promise.resolve()
      .then(() => unlisten?.())
      .catch((error: unknown) => reportBackgroundError("folders.scan.unlisten", error));
  const abortScan = () => {
    void removeListener();
  };

  if (signal.aborted) {
    await removeListener();
    signal.throwIfAborted();
  }

  if (unlisten) signal.addEventListener("abort", abortScan, { once: true });

  return scanIndexedFolders(paths, extensions, threads, merge).finally(() => {
    if (!unlisten) return;
    signal.removeEventListener("abort", abortScan);

    if (!signal.aborted) return removeListener();
  });
}

export function fingerprint(paths: string[], extensions: string[]): string {
  return `${extensions.join(",")}\n${paths.join("\n")}`;
}

export function folderTreesFromScan(results: FolderScanResult[]): FolderNode[] {
  const trees: FolderNode[] = [];

  for (const result of results) {
    if (result.entries.length > 0) trees.push(buildTree(result.entries, result.path));
  }

  return trees;
}
