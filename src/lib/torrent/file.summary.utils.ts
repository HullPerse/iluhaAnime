import type { TorrentFileInfo } from "@/types/torrent/torrent";
import type { FilesSummaryEntry, TorrentFilesSummary } from "@/types/torrent/file";

const summaries = new WeakMap<readonly TorrentFileInfo[], FilesSummaryEntry>();

function createEntry(files: readonly TorrentFileInfo[]): FilesSummaryEntry {
  let completed = 0;
  let missing = 0;
  let remaining = 0;

  for (const file of files) {
    if (file.completed) {
      completed += 1;
      if (!file.exists) missing += 1;
    } else {
      remaining += 1;
    }
  }

  return {
    completed,
    missing,
    remaining,
    selectionBytes: 0,
    selectionOnDisk: 0,
    selectionResolved: false,
    sequentialId: undefined,
    sequentialResolved: false,
    sequentialFile: undefined,
  };
}

/**
 * Returns cached file counts and selection totals for one files array.
 * The single scan is reused across renders and lite progress merges.
 */
export function summarizeTorrentFiles(
  files: readonly TorrentFileInfo[],
  sequentialId: number | null | undefined,
  includeSelection: boolean,
): TorrentFilesSummary {
  let entry = summaries.get(files);

  if (entry === undefined) {
    entry = createEntry(files);
    summaries.set(files, entry);
  }

  if (includeSelection && !entry.selectionResolved) {
    let selectionBytes = 0;
    let selectionOnDisk = 0;

    for (const file of files) {
      if (!file.selected) continue;
      selectionBytes += file.size;
      selectionOnDisk += file.on_disk_bytes ?? 0;
    }

    entry.selectionBytes = selectionBytes;
    entry.selectionOnDisk = selectionOnDisk;
    entry.selectionResolved = true;
  }

  if (!entry.sequentialResolved || entry.sequentialId !== sequentialId) {
    entry.sequentialResolved = true;
    entry.sequentialId = sequentialId;
    entry.sequentialFile =
      sequentialId === undefined || sequentialId === null
        ? undefined
        : files.find((file) => file.index === sequentialId);
  }

  return {
    completed: entry.completed,
    missing: entry.missing,
    remaining: entry.remaining,
    selectionBytes: entry.selectionBytes,
    selectionOnDisk: entry.selectionOnDisk,
    sequentialFile: entry.sequentialFile,
    orderable: entry.remaining > 1,
  };
}
