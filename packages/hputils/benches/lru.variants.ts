import type { LruCache } from "@hullperse/hp_utils/types";

export function createMapOnlyLru<K, V>(capacity: number): LruCache<K, V | undefined> {
  const values = new Map<K, V | undefined>();
  let lastKey: K | undefined;
  const isLast = (key: K) => key === lastKey || Object.is(key, lastKey);
  let hits = 0;
  let misses = 0;
  let evictions = 0;

  return {
    get(key) {
      const value = values.get(key);
      if (value === undefined && !values.has(key)) {
        misses += 1;

        return undefined;
      }
      if (!isLast(key)) {
        values.delete(key);
        values.set(key, value);
        lastKey = key;
      }
      hits += 1;

      return value;
    },
    peek: (key) => values.get(key),
    set(key, value) {
      if (isLast(key) && values.has(key)) {
        values.set(key, value);

        return;
      }
      if (!values.delete(key) && values.size >= capacity) {
        const oldest = values.keys().next();
        if (!oldest.done) {
          values.delete(oldest.value);
          evictions += 1;
        }
      }
      values.set(key, value);
      lastKey = key;
    },
    has: (key) => values.has(key),
    delete: (key) => values.delete(key),
    clear: () => values.clear(),
    stats: () => ({ capacity, size: values.size, hits, misses, evictions }),
  };
}

class CircularNode {
  prev = this;
  next = this;

  constructor(
    public key: number,
    public value: number,
  ) {}
}

export function createSentinelLru(capacity: number): LruCache<number, number> {
  const index = new Map<number, CircularNode>();
  const root = new CircularNode(0, 0);
  let hits = 0;
  let misses = 0;
  let evictions = 0;

  const detach = (node: CircularNode): void => {
    node.prev.next = node.next;
    node.next.prev = node.prev;
  };
  const append = (node: CircularNode): void => {
    node.prev = root.prev;
    node.next = root;
    root.prev.next = node;
    root.prev = node;
  };
  const touch = (node: CircularNode): void => {
    if (node !== root.prev) {
      detach(node);
      append(node);
    }
  };

  return {
    get(key) {
      const node = index.get(key);
      if (!node) {
        misses += 1;

        return undefined;
      }
      touch(node);
      hits += 1;

      return node.value;
    },
    peek: (key) => index.get(key)?.value,
    set(key, value) {
      const existing = index.get(key);
      if (existing) {
        existing.value = value;
        touch(existing);

        return;
      }
      if (index.size >= capacity) {
        index.delete(root.next.key);
        detach(root.next);
        evictions += 1;
      }
      const node = new CircularNode(key, value);
      index.set(key, node);
      append(node);
    },
    has: (key) => index.has(key),
    delete(key) {
      const node = index.get(key);
      if (!node) return false;
      index.delete(key);
      detach(node);

      return true;
    },
    clear() {
      index.clear();
      root.next = root;
      root.prev = root;
    },
    stats: () => ({ capacity, size: index.size, hits, misses, evictions }),
  };
}
