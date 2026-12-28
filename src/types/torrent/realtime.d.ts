import type { TorrentInfo } from "@/types/torrent/torrent";

export interface TorrentRealtimeQuery {
  data?: TorrentInfo[];
  error: unknown;
}
