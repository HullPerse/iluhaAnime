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

export type LruRemovalReason = "evict" | "replace" | "delete" | "clear";

export interface LruCacheOptions<K, V> {
  /** Positive safe integer entry limit. */
  maxEntries: number;
  /** Nonnegative safe integer weight limit. Defaults to Number.MAX_SAFE_INTEGER. */
  maxWeight?: number;
  /** Synchronously measures an entry on every set. Defaults to one per entry. */
  weight?: (value: V, key: K) => number;
  /**
   * Synchronously releases ownership after the last entry for a value is removed.
   * Values share ownership by Map equality within this cache. Hold external
   * borrows separately and defer final cleanup until those borrows expire.
   * Callbacks may use peek, has and stats on this cache.
   */
  dispose?: (value: V, reason: LruRemovalReason, key: K) => void;
}

export interface WeightedLruCacheStats extends LruCacheStats {
  weight: number;
  maxWeight: number;
}

export interface WeightedLruCache<K, V> extends LruCache<K, V> {
  /**
   * Stores and takes ownership of a value, then evicts least-recent entries as needed.
   * @param key Entry key.
   * @param value Value to measure and store.
   * @throws A measurement error or RangeError for invalid or oversized weights before
   * taking ownership. Throws AggregateError after committing if any disposal fails.
   */
  set: (key: K, value: V) => void;
  /** Removes a key. Throws AggregateError after committing if disposal fails. */
  delete: (key: K) => boolean;
  /** Empties the cache. Throws AggregateError after attempting all disposals if any fail. */
  clear: () => void;
  stats: () => WeightedLruCacheStats;
}

export interface CacheNode<K, V> {
  key: K;
  value: V;
  weight?: number;
  prev: CacheNode<K, V> | null;
  next: CacheNode<K, V> | null;
}

export interface LruRemoval<K, V> {
  key: K;
  value: V;
  reason: LruRemovalReason;
}

export interface LruStorage<K, V> {
  map: Map<K, CacheNode<K, V>>;
  maxSize: number;
  oldest: () => CacheNode<K, V> | null;
  removeNode: (node: CacheNode<K, V>) => void;
  appendNode: (node: CacheNode<K, V>) => void;
  touch: (node: CacheNode<K, V>) => void;
  clearNodes: () => void;
  recordEviction: () => void;
}
