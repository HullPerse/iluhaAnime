import type { TorrentBulkKind, TorrentBulkPayload } from "@/types/torrent/bulk";
import type { TorrentInfo } from "@/types/torrent/torrent";

export type TorrentBulkKind = "pause" | "resume" | "recheck" | "remove" | "trackers" | "limits";

export interface TorrentBulkPayload {
  tracker?: string;
  downloadBps?: number | null;
  uploadBps?: number | null;
}

export interface TorrentBulkApi {
  bulkBusy: boolean;
  recreateTargets: TorrentInfo[];
  setRecreateTargets: (targets: TorrentInfo[]) => void;
  recreateTorrents: (targets: TorrentInfo[]) => Promise<void>;
  runBulk: (
    kind: TorrentBulkKind,
    targets: TorrentInfo[],
    deleteFiles?: boolean,
    payload?: TorrentBulkPayload,
  ) => Promise<void>;
}
