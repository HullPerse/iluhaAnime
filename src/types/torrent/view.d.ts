import type { TorrentInfo } from "@/types/torrent/torrent";

export interface TorrentOrderCache {
  key: string;
  ids: number[];
  problemIds: number[];
  queueRank: Map<number, number>;
  items: TorrentInfo[];
}
