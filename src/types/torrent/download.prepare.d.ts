import type { TorrentInfoResult } from "@/types/api/torrent";
import type { TorrentFileInfo } from "@/types/torrent/torrent";

export type PendingTorrentInfo = Pick<
  TorrentInfoResult,
  "id" | "name" | "conflicting_files" | "has_common_folder"
> & {
  files: Pick<TorrentFileInfo, "index" | "name" | "size">[];
};
