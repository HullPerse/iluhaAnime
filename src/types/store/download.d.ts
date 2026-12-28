import type { PickerTorrent, PreparationInfo } from "@/types/torrent/torrent";

export type { TorrentInfoResult } from "@/types/api/torrent";
export type { PreparationInfo };

export type CachedMetadata = Pick<
  PickerTorrent,
  "name" | "files" | "conflictingFiles" | "hasCommonFolder"
>;

export type PreparationInput =
  | { kind: "magnet"; magnet: string; info?: PreparationInfo }
  | { kind: "file"; path: string; info?: PreparationInfo }
  | { kind: "bytes"; bytes: number[]; info?: PreparationInfo };
