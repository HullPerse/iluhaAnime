export type MangaSource =
  | "mangalib"
  | "mangadex"
  | "readmanga"
  | "selfmanga"
  | "asurascans"
  | "asurascansmy"
  | "wamanga"
  | "mangapill"
  | "ranobelib";

export interface MangaSourceEntry {
  id: MangaSource;
  name: string;
  language: string;
  catalog: boolean;
}
export type MangaPersonRole = "author" | "artist";
export interface MangaPersonSearch {
  name: string;
  role: MangaPersonRole;
  key?: string;
  source?: MangaSource;
}
export type MangaServer = "first" | "second" | "compressed";

export type MangaSourceNsfw = Record<string, boolean>;
