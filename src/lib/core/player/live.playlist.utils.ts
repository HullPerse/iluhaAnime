import { buildTree, findFolderOfFile, folderFilePaths } from "@/lib/player/player.tree.utils";
import { normalizePath } from "@/lib/core/watchers/paths.watcher.utils";
import type { VideoFileEntry } from "@/types/core/fs";
import type { PlannedInsert } from "@/types/core/live.playlist";

function findInsertionIndex(
  desiredKeys: readonly string[],
  workingKeys: readonly string[],
  index: number,
): number {
  for (let p = index - 1; p >= 0; p--) {
    const predecessor = workingKeys.indexOf(desiredKeys[p] ?? "");

    if (predecessor !== -1) return predecessor + 1;
  }

  for (let s = index + 1; s < desiredKeys.length; s++) {
    const successor = workingKeys.indexOf(desiredKeys[s] ?? "");

    if (successor !== -1) return successor;
  }

  return -1;
}

export function planLiveInserts(
  desired: string[],
  live: string[],
  anchor: string,
): PlannedInsert[] {
  const working = [...live];
  const workingKeys = live.map(normalizePath);
  const workingKeySet = new Set(workingKeys);

  if (!workingKeySet.has(normalizePath(anchor))) return [];
  const desiredKeys = desired.map(normalizePath);
  const ops: PlannedInsert[] = [];

  for (let d = 0; d < desired.length; d++) {
    const path = desired[d];
    const key = desiredKeys[d];

    if (workingKeySet.has(key)) continue;
    let at = findInsertionIndex(desiredKeys, workingKeys, d);

    if (at === -1) at = working.length;
    working.splice(at, 0, path);
    workingKeys.splice(at, 0, key);
    workingKeySet.add(key);
    ops.push({ path, index: at });
  }

  return ops;
}

export function planLiveRemovals(previous: string[], desired: string[], live: string[]): number[] {
  const previousKeys = new Set(previous.map(normalizePath));
  const desiredKeys = new Set(desired.map(normalizePath));
  const removals: number[] = [];
  live.forEach((path, index) => {
    const key = normalizePath(path);

    if (previousKeys.has(key) && !desiredKeys.has(key)) removals.push(index);
  });

  return removals.sort((a, b) => b - a);
}

export function desiredFolderPlaylist(
  entries: VideoFileEntry[],
  root: string,
  anchor: string,
): string[] | null {
  const folder = findFolderOfFile(buildTree(entries, root), anchor);

  if (!folder) return null;

  return folderFilePaths(folder);
}
