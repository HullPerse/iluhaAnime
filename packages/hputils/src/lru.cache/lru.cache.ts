import { attemptSync } from "../attempt/attempt.ts";
import { isFiniteNumber } from "../is/is.ts";
import type {
  CacheNode,
  LruStorage,
  LruCache,
  LruCacheOptions,
  LruCacheStats,
  LruRemoval,
  LruRemovalReason,
  WeightedLruCache,
  WeightedLruCacheStats,
} from "../types/core/cache.d.ts";

export type {
  LruCache,
  LruCacheOptions,
  LruCacheStats,
  LruRemovalReason,
  WeightedLruCache,
  WeightedLruCacheStats,
};

/**
 * Creates an optionally resource-owning cache bounded by entry count and weight.
 * @param options Limits and synchronous weight and disposal callbacks.
 * @returns An empty cache with cumulative statistics and current weight.
 * @example
 * const cache = createLruCache<string, ImageBitmap>({
 *   maxEntries: 30,
 *   maxWeight: 64 * 1024 * 1024,
 *   weight: bitmap => bitmap.width * bitmap.height * 4,
 *   dispose: bitmap => bitmap.close(),
 * });
 * @throws RangeError if a limit is invalid.
 */
export function createLruCache<K, V>(options: LruCacheOptions<K, V>): WeightedLruCache<K, V>;
/**
 * Creates a count-bounded recency cache. Reads via `get` promote entries.
 * @param capacity Maximum entries, rounded down with a minimum of one.
 * @returns An empty cache with cumulative statistics.
 * @example
 * const cache = createLruCache<string, string>(32);
 * @throws RangeError for a nonfinite capacity.
 */
export function createLruCache<K, V>(capacity: number): LruCache<K, V>;
export function createLruCache<K, V>(capacity: number | LruCacheOptions<K, V>): LruCache<K, V> {
  const maxEntries = typeof capacity === "number" ? capacity : capacity?.maxEntries;
  if (!isFiniteNumber(maxEntries)) throw new RangeError("Cache capacity must be finite");
  const invalidEntryLimit = !Number.isSafeInteger(maxEntries) || maxEntries < 1;
  if (typeof capacity !== "number" && invalidEntryLimit) {
    throw new RangeError("Cache maxEntries must be a positive safe integer");
  }
  const maxSize = Math.max(1, Math.floor(maxEntries));
  const map = new Map<K, CacheNode<K, V>>();
  let head: CacheNode<K, V> | null = null;
  let tail: CacheNode<K, V> | null = null;
  let hits = 0;
  let misses = 0;
  let evictions = 0;

  const detachNode = (node: CacheNode<K, V>): void => {
    if (node.prev) node.prev.next = node.next;
    else head = node.next;
    if (node.next) node.next.prev = node.prev;
    else tail = node.prev;
    node.prev = null;
    node.next = null;
  };

  const appendNode = (node: CacheNode<K, V>): void => {
    node.prev = tail;
    node.next = null;
    if (tail) tail.next = node;
    else head = node;
    tail = node;
  };

  const touch = (node: CacheNode<K, V>): void => {
    if (node === tail) return;
    detachNode(node);
    appendNode(node);
  };

  const removeNode = (node: CacheNode<K, V>): void => {
    map.delete(node.key);
    detachNode(node);
  };

  const clearNodes = (): void => {
    map.clear();
    head = null;
    tail = null;
  };

  const cache: LruCache<K, V> = {
    get(key) {
      const node = map.get(key);
      if (!node) {
        misses += 1;

        return undefined;
      }
      if (node !== tail) {
        detachNode(node);
        appendNode(node);
      }
      hits += 1;

      return node.value;
    },
    peek(key) {
      return map.get(key)?.value;
    },
    set(key, value) {
      const existing = map.get(key);
      if (existing) {
        existing.value = value;
        if (existing !== tail) {
          detachNode(existing);
          appendNode(existing);
        }

        return;
      }
      if (map.size >= maxSize && head) {
        map.delete(head.key);
        detachNode(head);
        evictions += 1;
      }
      const node: CacheNode<K, V> = { key, value, prev: null, next: null };
      map.set(key, node);
      appendNode(node);
    },
    has(key) {
      return map.has(key);
    },
    delete(key) {
      const node = map.get(key);
      if (!node) return false;
      map.delete(key);
      detachNode(node);

      return true;
    },
    clear: clearNodes,
    stats() {
      return { capacity: maxSize, size: map.size, hits, misses, evictions };
    },
  };

  if (typeof capacity === "number") return cache;

  return createWeightedCache(capacity, cache, {
    map,
    maxSize,
    oldest: () => head,
    removeNode,
    appendNode,
    touch,
    clearNodes,
    recordEviction: () => {
      evictions += 1;
    },
  });
}

function createWeightedCache<K, V>(
  options: LruCacheOptions<K, V>,
  cache: LruCache<K, V>,
  storage: LruStorage<K, V>,
): WeightedLruCache<K, V> {
  const { map, maxSize, oldest, removeNode, appendNode, touch, clearNodes, recordEviction } =
    storage;
  const { weight, dispose } = options;
  const maxWeight = options.maxWeight === undefined ? Number.MAX_SAFE_INTEGER : options.maxWeight;
  if (!Number.isSafeInteger(maxWeight) || maxWeight < 0) {
    throw new RangeError("Cache maxWeight must be a nonnegative safe integer");
  }

  const references = dispose ? new Map<V, number>() : undefined;
  let totalWeight = 0;
  let inCallback = false;

  const checkMutation = (): void => {
    if (inCallback) throw new Error("Cannot mutate this cache from a cache callback");
  };

  const release = (
    removals: LruRemoval<K, V>[],
    key: K,
    value: V,
    reason: LruRemovalReason,
  ): void => {
    if (!references) return;
    const count = references.get(value) ?? 0;
    if (count > 1) {
      references.set(value, count - 1);

      return;
    }
    references.delete(value);
    removals.push({ key, value, reason });
  };

  const disposeRemoved = (removals: LruRemoval<K, V>[]): void => {
    if (!dispose || removals.length === 0) return;
    const errors: Error[] = [];
    inCallback = true;
    try {
      for (const { key, value, reason } of removals) {
        const [, error] = attemptSync(() => dispose(value, reason, key));
        if (error) errors.push(error);
      }
    } finally {
      inCallback = false;
    }
    if (errors.length > 0) throw new AggregateError(errors, "Cache disposal failed");
  };

  const measure = (value: V, key: K): number => {
    inCallback = true;
    try {
      const entryWeight = weight ? weight(value, key) : 1;
      if (!Number.isSafeInteger(entryWeight) || entryWeight < 0 || entryWeight > maxWeight) {
        throw new RangeError(
          "Cache entry weight must be a nonnegative safe integer within maxWeight",
        );
      }

      return entryWeight;
    } finally {
      inCallback = false;
    }
  };

  const read = cache.get;

  return {
    ...cache,
    get(key) {
      checkMutation();

      return read(key);
    },
    set(key, value) {
      checkMutation();
      const entryWeight = measure(value, key);
      const removals: LruRemoval<K, V>[] = [];
      const existing = map.get(key);
      references?.set(value, (references.get(value) ?? 0) + 1);
      if (existing) {
        totalWeight -= existing.weight ?? 0;
        release(removals, existing.key, existing.value, "replace");
        existing.value = value;
        existing.weight = entryWeight;
        touch(existing);
      } else {
        const node: CacheNode<K, V> = { key, value, weight: entryWeight, prev: null, next: null };
        map.set(key, node);
        appendNode(node);
      }

      while (map.size > maxSize || totalWeight > maxWeight - entryWeight) {
        const node = oldest();
        if (!node) break;
        removeNode(node);
        totalWeight -= node.weight ?? 0;
        recordEviction();
        release(removals, node.key, node.value, "evict");
      }
      totalWeight += entryWeight;
      disposeRemoved(removals);
    },
    delete(key) {
      checkMutation();
      const node = map.get(key);
      if (!node) return false;
      removeNode(node);
      totalWeight -= node.weight ?? 0;
      const removals: LruRemoval<K, V>[] = [];
      release(removals, node.key, node.value, "delete");
      disposeRemoved(removals);

      return true;
    },
    clear() {
      checkMutation();
      const removals: LruRemoval<K, V>[] = [];
      if (references) {
        for (let node = oldest(); node; node = node.next) {
          release(removals, node.key, node.value, "clear");
        }
      }
      clearNodes();
      totalWeight = 0;
      disposeRemoved(removals);
    },
    stats() {
      return { ...cache.stats(), weight: totalWeight, maxWeight };
    },
  } satisfies WeightedLruCache<K, V>;
}

/** Shares one pending request per key until it settles. */
export function inflightFetch<V>(
  inflight: Map<string, Promise<V>>,
  key: string,
  start: () => Promise<V>,
): Promise<V> {
  const pending = inflight.get(key);
  if (pending) return pending;
  const request = start();
  const cleanup = () => {
    if (inflight.get(key) === request) inflight.delete(key);
  };
  request.then(cleanup).catch(cleanup);
  inflight.set(key, request);

  return request;
}
