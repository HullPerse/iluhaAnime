import type { ComponentProps } from "react";

import type { sortKeys } from "@/config/manga/library.config";
import type { LibraryCopy, MangaStatus } from "@/types/manga/api";
import type { HistoryEntry } from "@/types/manga/history";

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

export interface MangaLibraryView {
  readonly available: readonly LibraryCopy[];
  readonly matching: readonly LibraryCopy[];
  readonly items: readonly LibraryCopy[];
}

export interface MangaLibraryIndex {
  readonly pending: boolean;
  readonly success: boolean;
  readonly error: Error | null;
  readonly ready: boolean;
  readonly items: readonly LibraryCopy[];
  readonly itemByKey: ReadonlyMap<string, LibraryCopy>;
  readonly statuses: readonly MangaStatus[];
  readonly statusById: ReadonlyMap<string, MangaStatus>;
}

export interface MangaHistoryIndex {
  readonly pending: boolean;
  readonly success: boolean;
  readonly error: Error | null;
  readonly rows: readonly HistoryEntry[];
  readonly byKey: ReadonlyMap<string, HistoryEntry>;
}

export interface MangaIndexSnapshot {
  readonly library: MangaLibraryIndex;
  readonly history: MangaHistoryIndex;
}

export interface MangaIndexStore {
  readonly get: () => MangaIndexSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly set: (snapshot: MangaIndexSnapshot) => void;
}

export interface MangaIndexValue {
  readonly store: MangaIndexStore;
  readonly ensureHistory: () => void;
  readonly refetchLibrary: () => Promise<unknown>;
  readonly refetchHistory: () => Promise<unknown>;
}

export interface LibraryEntryProps {
  item: LibraryCopy;
  view: "cards" | "list";
  nsfw: Record<string, boolean>;
  status?: MangaStatus;
  listItemProps?: Pick<ComponentProps<"li">, "ref" | "aria-posinset" | "aria-setsize"> & {
    "data-index"?: number;
  };
}
