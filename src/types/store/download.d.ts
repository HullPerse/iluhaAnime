import { torrentApi } from "@/api/torrent.api";
import type { PickerTorrent, TorrentOrigin } from "@/types/torrent/torrent";

export type TorrentInfoResult = Awaited<ReturnType<typeof torrentApi.getTorrentInfo>>;

export interface PreparationInfo {
  seeders?: number;
  origin?: TorrentOrigin;
}

export interface CachedMetadata {
  name: string;
  files: PickerTorrent["files"];
  conflictingFiles: string[];
  hasCommonFolder: boolean;
}

export type PreparationInput =
  | { kind: "magnet"; magnet: string; info?: PreparationInfo }
  | { kind: "file"; path: string; info?: PreparationInfo }
  | { kind: "bytes"; bytes: number[]; info?: PreparationInfo };
