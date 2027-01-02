import { isFiniteNumber } from "../src/is/is.ts";
import type { LruCache, LruCacheStats, LruNode } from "../src/types/core/cache.d.ts";

/**
 * Creates a recency cache. `get` refreshes an entry, `peek` does not, and the oldest
 * entry is evicted when the capacity is full.
 * @param capacity Maximum entries, rounded down with a minimum of one.
 * @returns An empty recency cache with cumulative statistics.
 * @throws RangeError for a nonfinite capacity.
 */
export function createLegacyLru<K, V>(capacity: number): LruCache<K, V> {
  if (!isFiniteNumber(capacity)) throw new RangeError("Cache capacity must be finite");
  const maxSize = Math.max(1, Math.floor(capacity));
  const map = new Map<K, LruNode<K, V>>();
  let head: LruNode<K, V> | null = null;
  let tail: LruNode<K, V> | null = null;
  let hits = 0;
  let misses = 0;
  let evictions = 0;

  const detachNode = (node: LruNode<K, V>): void => {
    if (node.prev) node.prev.next = node.next;
    else head = node.next;
    if (node.next) node.next.prev = node.prev;
    else tail = node.prev;
    node.prev = null;
    node.next = null;
  };

  const appendNode = (node: LruNode<K, V>): void => {
    node.prev = tail;
    node.next = null;
    if (tail) tail.next = node;
    else head = node;
    tail = node;
  };

  return {
    get(key: K): V | undefined {
      const node = map.get(key);
      if (!node) {
        misses += 1;

        return undefined;
      }
      detachNode(node);
      appendNode(node);
      hits += 1;

      return node.value;
    },
    peek(key: K): V | undefined {
      return map.get(key)?.value;
    },
    set(key: K, value: V): void {
      const existing = map.get(key);
      if (existing) {
        existing.value = value;
        detachNode(existing);
        appendNode(existing);

        return;
      }
      if (map.size >= maxSize && head) {
        map.delete(head.key);
        detachNode(head);
        evictions += 1;
      }
      const node: LruNode<K, V> = { key, value, prev: null, next: null };
      map.set(key, node);
      appendNode(node);
    },
    has(key: K): boolean {
      return map.has(key);
    },
    delete(key: K): boolean {
      const node = map.get(key);
      if (!node) return false;
      map.delete(key);
      detachNode(node);

      return true;
    },
    clear(): void {
      map.clear();
      head = null;
      tail = null;
    },
    stats(): LruCacheStats {
      return { capacity: maxSize, size: map.size, hits, misses, evictions };
    },
  };
}

export function createReuseLru<K, V>(capacity: number): LruCache<K, V> {
  if (!isFiniteNumber(capacity)) throw new RangeError("Cache capacity must be finite");
  const maxSize = Math.max(1, Math.floor(capacity));
  const map = new Map<K, LruNode<K, V>>();
  let head: LruNode<K, V> | null = null;
  let tail: LruNode<K, V> | null = null;
  let hits = 0;
  let misses = 0;
  let evictions = 0;

  const detachNode = (node: LruNode<K, V>): void => {
    if (node.prev) node.prev.next = node.next;
    else head = node.next;
    if (node.next) node.next.prev = node.prev;
    else tail = node.prev;
    node.prev = null;
    node.next = null;
  };

  const appendNode = (node: LruNode<K, V>): void => {
    node.prev = tail;
    node.next = null;
    if (tail) tail.next = node;
    else head = node;
    tail = node;
  };

  return {
    get(key: K): V | undefined {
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
    peek(key: K): V | undefined {
      return map.get(key)?.value;
    },
    set(key: K, value: V): void {
      const existing = map.get(key);
      if (existing) {
        existing.value = value;
        if (existing !== tail) {
          detachNode(existing);
          appendNode(existing);
        }

        return;
      }
      let node = head;
      if (map.size >= maxSize && node) {
        map.delete(node.key);
        detachNode(node);
        evictions += 1;
        node.key = key;
        node.value = value;
      } else {
        node = { key, value, prev: null, next: null };
      }
      map.set(key, node);
      appendNode(node);
    },
    has(key: K): boolean {
      return map.has(key);
    },
    delete(key: K): boolean {
      const node = map.get(key);
      if (!node) return false;
      map.delete(key);
      detachNode(node);

      return true;
    },
    clear(): void {
      map.clear();
      head = null;
      tail = null;
    },
    stats(): LruCacheStats {
      return { capacity: maxSize, size: map.size, hits, misses, evictions };
    },
  };
}
