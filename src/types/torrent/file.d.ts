import type { TorrFilesBatchEntry } from "@/types/api/torrent";
import type { TorrentFileInfo } from "@/types/torrent/torrent";

export interface TorrentFilesSummary {
  completed: number;
  missing: number;
  remaining: number;
  selectionBytes: number;
  selectionOnDisk: number;
  sequentialFile: TorrentFileInfo | undefined;
  orderable: boolean;
}

export interface FilesSummaryEntry {
  completed: number;
  missing: number;
  remaining: number;
  selectionBytes: number;
  selectionOnDisk: number;
  selectionResolved: boolean;
  sequentialId: number | null | undefined;
  sequentialResolved: boolean;
  sequentialFile: TorrentFileInfo | undefined;
}

export interface FilesStatus {
  pending: Set<number>;
  errors: Record<number, string>;
}

export type TorrentFilesBatchFn = (
  ids: readonly number[],
  entries: readonly TorrFilesBatchEntry[],
  error: Error | null,
) => Record<number, string>;
