import type { TorrentFileInfo } from "@/types/torrent/torrent";

function sameTorrentFileRow(prev: TorrentFileInfo, next: TorrentFileInfo): boolean {
  return (
    prev.index === next.index &&
    prev.name === next.name &&
    prev.size === next.size &&
    prev.progress_bytes === next.progress_bytes &&
    (prev.on_disk_bytes ?? 0) === (next.on_disk_bytes ?? 0) &&
    prev.completed === next.completed &&
    prev.selected === next.selected &&
    prev.priority === next.priority &&
    prev.exists === next.exists
  );
}

export function sameTorrentFiles(
  prev: readonly TorrentFileInfo[],
  next: readonly TorrentFileInfo[],
): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;

  for (let index = 0; index < prev.length; index++) {
    const prevFile = prev[index];
    const nextFile = next[index];

    if (prevFile === undefined || nextFile === undefined) return false;
    if (!sameTorrentFileRow(prevFile, nextFile)) return false;
  }

  return true;
}

/**
 * Merges a lite file response into full file data, keeping full-only disk fields.
 * Returns null when the lite response no longer matches the full file list.
 */
export function mergeLiteTorrentFiles(
  prev: TorrentFileInfo[],
  lite: readonly TorrentFileInfo[],
): TorrentFileInfo[] | null {
  if (prev.length !== lite.length) return null;

  let changed = false;
  const merged: TorrentFileInfo[] = [];

  for (let position = 0; position < prev.length; position++) {
    const prevFile = prev[position];
    const liteFile = lite[position];

    if (prevFile === undefined || liteFile === undefined) return null;
    const sameIdentity =
      prevFile.index === liteFile.index &&
      prevFile.name === liteFile.name &&
      prevFile.size === liteFile.size;

    if (!sameIdentity) return null;

    const exists = liteFile.completed ? true : prevFile.exists;
    const onDiskBytes = prevFile.on_disk_bytes;
    const same =
      prevFile.progress_bytes === liteFile.progress_bytes &&
      prevFile.completed === liteFile.completed &&
      prevFile.selected === liteFile.selected &&
      prevFile.priority === liteFile.priority &&
      prevFile.exists === exists &&
      prevFile.on_disk_bytes === onDiskBytes;

    if (same) {
      merged.push(prevFile);
      continue;
    }

    changed = true;
    merged.push({
      ...prevFile,
      progress_bytes: liteFile.progress_bytes,
      completed: liteFile.completed,
      selected: liteFile.selected,
      priority: liteFile.priority,
      exists,
      on_disk_bytes: onDiskBytes,
    });
  }

  return changed ? merged : prev;
}
