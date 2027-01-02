import type { FolderNode } from "@/types/torrent/torrent";
import type {
  LruRemovalReason,
  WeightedLruCache,
  WeightedLruCacheStats,
} from "@hullperse/hp_utils/lruCache";

export interface AppCacheRecord<T = unknown> {
  namespace: string;
  key: string;
  payload: T;
  expiresAt: number | null;
  updatedAt: number;
}

export type RawAppCacheRecord = AppCacheRecord<string>;

export interface CacheStore {
  folderTrees: { path: string; tree: FolderNode }[];
  lastSaveDir: string;
  seedPreferences: Record<number, boolean>;
  episodeTracker: Record<number, number>;
  torrentOrder: number[];

  setFolderTrees: (trees: { path: string; tree: FolderNode }[]) => void;
  setLastSaveDir: (dir: string) => void;
  setSeedPreference: (id: number, enabled: boolean) => void;
  removeSeedPreference: (id: number) => void;
  setEpisodeTracker: (tracker: Record<number, number>) => void;
  syncTorrentOrder: (ids: number[]) => void;
  moveTorrentOrder: (id: number, neighborId: number) => void;
  moveTorrentOrderTo: (id: number, targetId: number) => void;
}

export interface WeightedLruLease<V> {
  readonly value: V;
  release: () => void;
}

export interface WeightedLruStats extends WeightedLruCacheStats {
  leases: number;
  disposals: number;
}

export interface LeasedLruCache<K, V> extends WeightedLruCache<K, V> {
  acquire: (key: K) => WeightedLruLease<V> | undefined;
  setLeased: (key: K, value: V) => WeightedLruLease<V>;
  stats: () => WeightedLruStats;
}

export interface WeightedLruEntry<K, V> {
  readonly value: V;
  weight: number;
  refs: number;
  disposed: boolean;
  removal: { reason: LruRemovalReason; key: K } | null;
}
