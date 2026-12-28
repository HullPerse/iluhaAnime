export interface LruCacheStats {
  capacity: number;
  size: number;
  hits: number;
  misses: number;
  evictions: number;
}

export interface LruCache<K, V> {
  /** Reads an entry, promotes it to most recent and records a hit or miss. */
  get: (key: K) => V | undefined;
  /** Reads an entry without changing recency or counters. */
  peek: (key: K) => V | undefined;
  /** Inserts or promotes an entry, evicting the oldest entry when a new key exceeds capacity. */
  set: (key: K, value: V) => void;
  /** Reports membership without changing recency or counters. */
  has: (key: K) => boolean;
  /** Removes the entry and reports whether it existed. Explicit removals do not count as evictions. */
  delete: (key: K) => boolean;
  /** Removes all entries while preserving cumulative counters. */
  clear: () => void;
  /** Returns current size, capacity and cumulative lookup and eviction counts. */
  stats: () => LruCacheStats;
}

export interface LruNode<K, V> {
  key: K;
  value: V;
  prev: LruNode<K, V> | null;
  next: LruNode<K, V> | null;
}
