export type TorrentTagKey =
  | "quality"
  | "res"
  | "codec"
  | "lang"
  | "seeds"
  | "seeders"
  | "size"
  | "source"
  | "is"
  | "year"
  | "season"
  | "ep"
  | "group"
  | "audio";

export interface TorrentTag {
  key: TorrentTagKey;
  op: string;
  value: string;
  raw: string;
  start: number;
  end: number;
}

export interface ParsedTorrentTags {
  cleanQuery: string;
  tags: TorrentTag[];
}
