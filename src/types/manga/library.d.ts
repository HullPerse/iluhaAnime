import type { sortKeys } from "@/config/manga/library.config";
import type { LibraryCopy } from "@/types/manga/api";

export type LibrarySortKey = (typeof sortKeys)[number];

export type LibraryChange =
  | { kind: "status"; status: string; allowDuplicate?: boolean }
  | { kind: "favourite"; id: string; favourite: boolean };

export interface LibraryRefreshProg {
  done: number;
  total: number;
  failed: number;
  scope: string;
}

export interface MangaUpdateNotif {
  newChapters: number;
  statusChange: [string, string] | null;
}

export interface MangaRefreshEvent {
  item: Pick<LibraryCopy, "id" | "title" | "status">;
  notification: MangaUpdateNotif;
}

export interface MangaUpdateNotice {
  title: string;
  message: string;
  eventKey: string;
}

export interface MangaRefreshOpts {
  status?: string;
  scope?: string;
  signal?: AbortSignal;
  background?: boolean;
  onProgress?: (progress: LibraryRefreshProg) => void;
  onNotification?: (item: LibraryCopy, notification: MangaUpdateNotif) => void;
}
