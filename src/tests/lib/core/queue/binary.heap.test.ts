import { describe, expect, it } from "vite-plus/test";

import { BinaryHeap } from "@/lib/core/queue/binary.heap.utils";

describe("BinaryHeap", () => {
  it("pops values in comparator order and exposes the root with peek", () => {
    const heap = new BinaryHeap<number>((left, right) => left - right);

    for (const value of [5, 1, 8, 3, 2, 7]) heap.push(value);

    expect(heap.peek()).toBe(1);
    expect(heap.size).toBe(6);

    const popped: number[] = [];

    while (heap.size > 0) {
      const value = heap.pop();

      if (value !== undefined) popped.push(value);
    }

    expect(popped).toEqual([1, 2, 3, 5, 7, 8]);
    expect(heap.pop()).toBeUndefined();
    expect(heap.peek()).toBeUndefined();
  });

  it("keeps equal keys in insertion sequence order through the comparator tie-break", () => {
    const heap = new BinaryHeap<{ seq: number; page: number }>((left, right) => {
      const byPage = left.page - right.page;

      return byPage === 0 ? left.seq - right.seq : byPage;
    });

    for (const [seq, page] of [
      [0, 2],
      [1, 1],
      [2, 1],
      [3, 3],
      [4, 1],
    ]) {
      heap.push({ seq, page });
    }

    const order: number[] = [];

    while (heap.size > 0) {
      const value = heap.pop();

      if (value !== undefined) order.push(value.seq);
    }

    expect(order).toEqual([1, 2, 4, 0, 3]);
  });

  it("matches a full sort for a deterministic mixed insertion sequence", () => {
    const heap = new BinaryHeap<number>((left, right) => left - right);
    const values = Array.from({ length: 257 }, (_, index) => ((index * 73) % 131) - 40);

    for (const value of values) heap.push(value);
    const actual: number[] = [];

    while (heap.size > 0) {
      const value = heap.pop();

      if (value !== undefined) actual.push(value);
    }

    expect(actual).toEqual([...values].sort((left, right) => left - right));
  });
});
