import type {
  IndexedDeque,
  IndexedDequeEntry,
  IndexedDequeNode,
} from "../types/core/indexed.deque.d.ts";

export type { IndexedDeque, IndexedDequeEntry };

/**
 * Creates a double-ended queue indexed by unique keys, using Map key equality.
 * Pushing an existing key replaces its value and moves it to the requested end.
 * Nodes stay private. To transfer an entry, remove it and push its key and value
 * into the destination. Check destination membership first to preserve an existing entry.
 * @returns An empty deque with expected constant-time keyed and end operations.
 * @example
 * const queue = createIndexedDeque<string, number>();
 * queue.pushBack("job", 1);
 * queue.moveToFront("job");
 * const next = queue.popFront(); // ["job", 1]
 */
export function createIndexedDeque<K, V>(): IndexedDeque<K, V> {
  const index = new Map<K, IndexedDequeNode<K, V>>();
  let head: IndexedDequeNode<K, V> | null = null;
  let tail: IndexedDequeNode<K, V> | null = null;
  let version = 0;

  const detach = (node: IndexedDequeNode<K, V>): void => {
    if (node.prev) node.prev.next = node.next;
    else head = node.next;
    if (node.next) node.next.prev = node.prev;
    else tail = node.prev;
  };

  const attach = (node: IndexedDequeNode<K, V>, front: boolean): void => {
    if (front) {
      node.prev = null;
      node.next = head;
      if (head) head.prev = node;
      else tail = node;
      head = node;

      return;
    }
    node.prev = tail;
    node.next = null;
    if (tail) tail.next = node;
    else head = node;
    tail = node;
  };

  const move = (node: IndexedDequeNode<K, V>, front: boolean): void => {
    if (node === (front ? head : tail)) return;
    detach(node);
    attach(node, front);
    version += 1;
  };

  const push = (key: K, value: V, front: boolean): void => {
    const existing = index.get(key);
    if (existing) {
      existing.value = value;
      move(existing, front);

      return;
    }
    const node: IndexedDequeNode<K, V> = { key, value, prev: null, next: null };
    index.set(key, node);
    attach(node, front);
    version += 1;
  };

  const entry = (node: IndexedDequeNode<K, V> | null): IndexedDequeEntry<K, V> | undefined =>
    node ? [node.key, node.value] : undefined;

  const remove = (node: IndexedDequeNode<K, V> | null): IndexedDequeEntry<K, V> | undefined => {
    if (!node) return undefined;
    index.delete(node.key);
    detach(node);
    version += 1;

    return entry(node);
  };

  const moveKey = (key: K, front: boolean): boolean => {
    const node = index.get(key);
    if (!node) return false;
    move(node, front);

    return true;
  };

  function* iterate(expectedVersion: number): IterableIterator<IndexedDequeEntry<K, V>> {
    let node = head;
    while (true) {
      if (version !== expectedVersion) throw new Error("Deque order changed during iteration");
      if (!node) return;
      yield [node.key, node.value];
      node = node.next;
    }
  }

  return {
    get size() {
      return index.size;
    },
    pushFront: (key, value) => push(key, value, true),
    pushBack: (key, value) => push(key, value, false),
    popFront: () => remove(head),
    popBack: () => remove(tail),
    peekFront: () => entry(head),
    peekBack: () => entry(tail),
    get: (key) => index.get(key)?.value,
    has: (key) => index.has(key),
    remove: (key) => remove(index.get(key) ?? null),
    moveToFront: (key) => moveKey(key, true),
    moveToBack: (key) => moveKey(key, false),
    clear() {
      if (index.size === 0) return;
      index.clear();
      head = null;
      tail = null;
      version += 1;
    },
    [Symbol.iterator]: () => iterate(version),
  };
}
