export type IndexedDequeEntry<K, V> = readonly [key: K, value: V];

export interface IndexedDeque<K, V> extends Iterable<IndexedDequeEntry<K, V>> {
  readonly size: number;
  pushFront: (key: K, value: V) => void;
  pushBack: (key: K, value: V) => void;
  popFront: () => IndexedDequeEntry<K, V> | undefined;
  popBack: () => IndexedDequeEntry<K, V> | undefined;
  peekFront: () => IndexedDequeEntry<K, V> | undefined;
  peekBack: () => IndexedDequeEntry<K, V> | undefined;
  get: (key: K) => V | undefined;
  has: (key: K) => boolean;
  remove: (key: K) => IndexedDequeEntry<K, V> | undefined;
  /**
   * Moves an existing entry to the front.
   * @param key Entry key.
   * @returns Whether the key exists, including when it is already first.
   */
  moveToFront: (key: K) => boolean;
  /**
   * Moves an existing entry to the back.
   * @param key Entry key.
   * @returns Whether the key exists, including when it is already last.
   */
  moveToBack: (key: K) => boolean;
  clear: () => void;
  /**
   * Iterates front to back. In-place value updates are observed when reached.
   * @returns An iterator over key-value pairs.
   * @throws Error on the next step after an insertion, removal or reorder.
   */
  [Symbol.iterator]: () => IterableIterator<IndexedDequeEntry<K, V>>;
}

export interface IndexedDequeNode<K, V> {
  key: K;
  value: V;
  prev: IndexedDequeNode<K, V> | null;
  next: IndexedDequeNode<K, V> | null;
}
