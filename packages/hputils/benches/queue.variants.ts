import type { IndexedDequeEntry } from "@hullperse/hp_utils/indexedDeque";

type TaskEntry = IndexedDequeEntry<number, number>;
export interface BenchQueue {
  pushBack: (key: number, value: number) => void;
  popFront: () => TaskEntry | undefined;
  remove: (key: number) => TaskEntry | undefined;
  moveToFront: (key: number) => boolean;
}

export function createArrayQueue(): BenchQueue {
  const keys: number[] = [];

  return {
    pushBack(key) {
      keys.push(key);
    },
    popFront() {
      const key = keys.shift();

      return key === undefined ? undefined : [key, key];
    },
    remove(key) {
      const index = keys.indexOf(key);
      if (index < 0) return undefined;
      keys.splice(index, 1);

      return [key, key];
    },
    moveToFront(key) {
      const index = keys.indexOf(key);
      if (index < 0) return false;
      if (index > 0) {
        keys.splice(index, 1);
        keys.unshift(key);
      }

      return true;
    },
  };
}

export function createRingQueue(capacity: number): BenchQueue {
  const keys = new Float64Array(capacity);
  let head = 0;
  let size = 0;

  const slot = (offset: number) => (head + offset) % capacity;
  const find = (key: number): number => {
    for (let offset = 0; offset < size; offset += 1) {
      if (keys[slot(offset)] === key) return offset;
    }

    return -1;
  };

  return {
    pushBack(key) {
      const at = slot(size);
      keys[at] = key;
      size += 1;
    },
    popFront() {
      if (!size) return undefined;
      const result: TaskEntry = [keys[head], keys[head]];
      head = slot(1);
      size -= 1;

      return result;
    },
    remove(key) {
      const offset = find(key);
      if (offset < 0) return undefined;
      if (offset < size / 2) {
        for (let i = offset; i > 0; i -= 1) {
          keys[slot(i)] = keys[slot(i - 1)];
        }
        head = slot(1);
      } else {
        for (let i = offset; i < size - 1; i += 1) {
          keys[slot(i)] = keys[slot(i + 1)];
        }
      }
      size -= 1;

      return [key, key];
    },
    moveToFront(key) {
      const offset = find(key);
      if (offset < 0) return false;
      for (let i = offset; i > 0; i -= 1) {
        keys[slot(i)] = keys[slot(i - 1)];
      }
      keys[head] = key;

      return true;
    },
  };
}
