import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { useFolderChanged } from "@/hooks/watcher/changes.watcher.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { isExtraFile } from "@/lib/core/shared/extra.utils";
import { formatScanErrorDetail, showErrorOnce } from "@/lib/core/ui/notification.utils";
import {
  patchableVideoChanges,
  touchesExtensions,
} from "@/lib/core/watchers/changes.watcher.utils";
import { normalizePath } from "@/lib/core/watchers/paths.watcher.utils";
import { folderScanBus } from "@/lib/core/watchers/scan.bus.utils";
import { tr } from "@/lib/locale/i18n.utils";
import { buildTree, patchTreeFile, removeTreeFile } from "@/lib/player/player.tree.utils";
import { cacheAtoms, setFolderTrees } from "@/store/cache.store";
import { settingsAtoms } from "@/store/settings.store";
import type { PatchScanOutcome } from "@/types/core/scan.bus";
import type { FolderChange } from "@/types/core/watcher";
import type { PlayerFolderSyncOpts } from "@/types/player/folder.sync";
import type { FolderNode } from "@/types/torrent/torrent";

function reportScanError(scope: string, error: Error): void {
  reportBackgroundError(scope, error);

  if (settingsAtoms.notifyScanErrors.get()) {
    showErrorOnce("folders-scan", tr("notification.scan.failed"), formatScanErrorDetail(error));
  }
}

function applyPatch(tree: FolderNode, patch: Extract<PatchScanOutcome, { kind: "patch" }>) {
  let edited: FolderNode | null = tree;

  for (const path of patch.removed) {
    edited = removeTreeFile(edited, path);

    if (!edited) return null;
  }

  for (const file of patch.fresh) {
    edited = patchTreeFile(edited, file);

    if (!edited) return null;
  }

  return edited;
}

function updateTree(root: string, tree: FolderNode | null): void {
  const key = normalizePath(root);
  const current = cacheAtoms.folderTrees.get();
  const entry = current.find((item) => normalizePath(item.path) === key);
  const hasFiles = tree && (tree.files.length > 0 || tree.children.length > 0);

  if (!hasFiles) {
    if (entry) setFolderTrees(current.filter((item) => item !== entry));

    return;
  }

  const next = { path: tree.path, tree };
  setFolderTrees(
    entry ? current.map((item) => (item === entry ? next : item)) : [...current, next],
  );
}

async function syncRoot(
  root: string,
  changes: FolderChange[],
  extensions: string[],
  threads: number,
  signal: AbortSignal,
): Promise<void> {
  const bus = folderScanBus();
  const request = { root, extensions, threads };
  const key = normalizePath(root);

  if (patchableVideoChanges(changes, extensions)) {
    const upserts = changes.filter(({ kind }) => kind !== "removed").map(({ path }) => path);
    const removals = changes.filter(({ kind }) => kind === "removed").map(({ path }) => path);
    const [result, error] = await attempt(bus.patchScan({ ...request, upserts, removals }));

    if (signal.aborted) return;

    if (error) reportScanError("folders.patch", error);
    else if (result.kind === "full") {
      updateTree(root, buildTree(result.entries, root));

      return;
    } else {
      const current = cacheAtoms.folderTrees.get();
      const entry = current.find((item) => normalizePath(item.path) === key);
      const tree = entry && applyPatch(entry.tree, result);

      if (tree) {
        updateTree(root, tree);

        return;
      }
    }
  }

  const [entries, error] = await attempt(bus.fullScan(request));

  if (signal.aborted) return;

  if (error) reportScanError("folders.rescan", error);
  else updateTree(root, buildTree(entries, root));
}

export function usePlayerFolderSync(options: PlayerFolderSyncOpts): void {
  const { savedFolderPaths, videoExtensions, scanThreads } = options;
  const queryClient = useQueryClient();
  const scope = useRef<AbortSignal | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller.signal;

    return () => controller.abort();
  }, [savedFolderPaths, videoExtensions, scanThreads]);

  useFolderChanged(
    ({ changes }) => {
      if (changes.some(({ path }) => isExtraFile(path))) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.extraFilesScope() });
      }

      const signal = scope.current;

      if (!signal || signal.aborted || !touchesExtensions(changes, videoExtensions)) return;
      const roots = new Map(savedFolderPaths.map((path) => [normalizePath(path), path]));
      const byRoot = new Map<string, FolderChange[]>();

      for (const change of changes) {
        const root = roots.get(normalizePath(change.root));

        if (!root) continue;
        const existing = byRoot.get(root);

        if (existing) existing.push(change);
        else byRoot.set(root, [change]);
      }

      for (const [root, rootChanges] of byRoot) {
        void syncRoot(root, rootChanges, videoExtensions, scanThreads, signal).catch(
          (error: unknown) => reportBackgroundError("folders.sync", error),
        );
      }
    },
    { errorTag: "folderscan" },
  );
}
