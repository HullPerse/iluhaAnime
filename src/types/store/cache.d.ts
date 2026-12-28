import type { Persistor } from "@/types/core/persist";
import type { Cell } from "@/types/core/signal";
import type { CacheStore } from "@/types/core/cache";
import type { FolderNode } from "@/types/torrent/torrent";

export type CacheActionKeys =
  | "setEpisodeTracker"
  | "syncTorrentOrder"
  | "moveTorrentOrder"
  | "moveTorrentOrderTo"
  | "setFolderTrees"
  | "setLastSaveDir"
  | "setSeedPreference"
  | "removeSeedPreference";

export type CacheData = Omit<CacheStore, CacheActionKeys>;

export interface CacheSignalOptions {
  getStorage?: () => Storage | undefined;
  debounceMs?: number;
}

export interface CacheSignalStore {
  atoms: { [K in keyof CacheData]: Cell<CacheData[K]> };
  persistor: Persistor;
  setEpisodeTracker: (tracker: CacheData["episodeTracker"]) => void;
  syncTorrentOrder: (ids: number[]) => void;
  moveTorrentOrder: (id: number, neighborId: number) => void;
  moveTorrentOrderTo: (id: number, targetId: number) => void;
  setFolderTrees: (trees: { path: string; tree: FolderNode }[]) => void;
  setLastSaveDir: (dir: string) => void;
  setSeedPreference: (id: number, enabled: boolean) => void;
  removeSeedPreference: (id: number) => void;
}
