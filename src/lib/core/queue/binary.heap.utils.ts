import type { HeapComparator, HeapQueue } from "@/types/core/queue";

/** Binary min-heap ordered by a comparator; equal values stay in insertion order when compared with a sequence tie-break. */
export class BinaryHeap<T> implements HeapQueue<T> {
  private readonly items: T[] = [];
  private readonly compare: HeapComparator<T>;

  constructor(compare: HeapComparator<T>) {
    this.compare = compare;
  }

  get size(): number {
    return this.items.length;
  }

  push(value: T): void {
    const items = this.items;
    let at = items.length;

    items.push(value);

    while (at > 0) {
      const parent = (at - 1) >> 1;
      const parentValue = items[parent];

      if (this.compare(parentValue, value) <= 0) break;
      items[at] = parentValue;
      at = parent;
    }

    items[at] = value;
  }

  pop(): T | undefined {
    const items = this.items;

    if (items.length === 0) return undefined;
    const root = items[0];
    const last = items.pop();

    if (last === undefined || items.length === 0) return root;
    let at = 0;
    const length = items.length;

    while (true) {
      const left = at * 2 + 1;

      if (left >= length) break;
      const right = left + 1;
      let child = left;
      let childValue = items[left];

      if (right < length) {
        const rightValue = items[right];

        if (this.compare(rightValue, childValue) < 0) {
          child = right;
          childValue = rightValue;
        }
      }

      if (this.compare(last, childValue) <= 0) break;
      items[at] = childValue;
      at = child;
    }

    items[at] = last;

    return root;
  }

  peek(): T | undefined {
    return this.items[0];
  }
}
