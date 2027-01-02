import { describe, expect, it, vi } from "vite-plus/test";

import { createWeightedLru } from "@/lib/core/cache/weighted.lru.utils";

function makeResource(id: string, weight: number) {
  const close = vi.fn<() => void>();

  return { id, weight, close };
}

describe("createWeightedLru", () => {
  it("evicts the least recently used entry by count and tracks weight", () => {
    const disposed: string[] = [];
    const cache = createWeightedLru<string, ReturnType<typeof makeResource>>({
      maxEntries: 2,
      maxWeight: 100,
      weight: (entry) => entry.weight,
      dispose: (entry) => {
        disposed.push(entry.id);
      },
    });
    const first = makeResource("first", 60);
    const second = makeResource("second", 30);
    const third = makeResource("third", 20);

    cache.set("first", first);
    cache.set("second", second);
    expect(cache.get("first")).toBe(first);
    cache.set("third", third);

    expect(cache.has("second")).toBe(false);
    expect(cache.get("first")).toBe(first);
    expect(cache.get("third")).toBe(third);
    expect(disposed).toEqual(["second"]);
    expect(cache.stats()).toEqual({
      capacity: 2,
      maxWeight: 100,
      size: 2,
      weight: 80,
      hits: 3,
      misses: 0,
      evictions: 1,
      leases: 0,
      disposals: 1,
    });
  });

  it("enforces the weight budget when fewer than maxEntries entries exceed it", () => {
    const cache = createWeightedLru<string, number>({
      maxEntries: 10,
      maxWeight: 100,
      weight: (value) => value,
    });

    cache.set("first", 60);
    cache.set("second", 50);

    expect(cache.stats().size).toBe(1);
    expect(cache.stats().weight).toBe(50);
    expect(cache.stats().evictions).toBe(1);
    expect(cache.has("first")).toBe(false);
    expect(cache.peek("second")).toBe(50);
  });

  it("defers disposal of an evicted or replaced entry until its final lease is released", () => {
    const cache = createWeightedLru<string, ReturnType<typeof makeResource>>({
      maxEntries: 1,
      maxWeight: 1000,
      weight: (entry) => entry.weight,
      dispose: (entry) => {
        entry.close();
      },
    });
    const first = makeResource("first", 10);
    const second = makeResource("second", 10);
    const firstLease = cache.setLeased("key", first);
    const secondLease = cache.setLeased("key", second);

    expect(first.close).not.toHaveBeenCalled();
    expect(secondLease.value).toBe(second);
    firstLease.release();
    firstLease.release();
    expect(first.close).toHaveBeenCalledTimes(1);

    cache.clear();
    expect(second.close).not.toHaveBeenCalled();
    secondLease.release();
    expect(second.close).toHaveBeenCalledTimes(1);
    expect(cache.stats().leases).toBe(0);
    expect(cache.stats().disposals).toBe(2);
  });

  it("evicts a leased old entry from the cache without closing it before release", () => {
    const cache = createWeightedLru<string, ReturnType<typeof makeResource>>({
      maxEntries: 1,
      maxWeight: 1000,
      weight: (entry) => entry.weight,
      dispose: (entry) => {
        entry.close();
      },
    });
    const oldEntry = makeResource("old", 10);
    const newEntry = makeResource("new", 10);

    cache.set("old", oldEntry);
    const lease = cache.acquire("old");
    expect(lease).toBeDefined();
    cache.set("new", newEntry);

    expect(cache.has("old")).toBe(false);
    expect(cache.has("new")).toBe(true);
    expect(oldEntry.close).not.toHaveBeenCalled();
    lease?.release();
    expect(oldEntry.close).toHaveBeenCalledTimes(1);
    expect(newEntry.close).not.toHaveBeenCalled();
  });

  it("does not cache an oversized leased value but keeps it alive until release", () => {
    const cache = createWeightedLru<string, ReturnType<typeof makeResource>>({
      maxEntries: 3,
      maxWeight: 100,
      weight: (entry) => entry.weight,
      dispose: (entry) => {
        entry.close();
      },
    });
    const oversized = makeResource("oversized", 101);
    const lease = cache.setLeased("oversized", oversized);

    expect(cache.stats().size).toBe(0);
    expect(cache.stats().weight).toBe(0);
    expect(oversized.close).not.toHaveBeenCalled();
    expect(lease.value).toBe(oversized);
    lease.release();
    expect(oversized.close).toHaveBeenCalledTimes(1);
  });

  it("counts misses and explicit deletions without counting evictions", () => {
    const cache = createWeightedLru<string, number>({
      maxEntries: 2,
      maxWeight: 100,
      weight: (value) => value,
    });

    cache.set("entry", 10);
    expect(cache.delete("entry")).toBe(true);
    expect(cache.delete("entry")).toBe(false);
    expect(cache.get("entry")).toBeUndefined();
    expect(cache.stats()).toMatchObject({
      size: 0,
      weight: 0,
      hits: 0,
      misses: 1,
      evictions: 0,
    });
  });
});
