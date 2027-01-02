import assert from "node:assert/strict";
import { test } from "node:test";
import { createLruCache } from "@hullperse/hp_utils/lruCache";
import type { LruRemovalReason } from "@hullperse/hp_utils/types";
import { seededRandom } from "./random.fixture.ts";

void test("preserves numeric capacity, counters, undefined hits and exact stats shape", () => {
  const cache = createLruCache<string, undefined>(-2.7);
  assert.deepEqual(cache.stats(), { capacity: 1, size: 0, hits: 0, misses: 0, evictions: 0 });
  cache.set("a", undefined);
  assert.equal(cache.get("a"), undefined);
  assert.equal(cache.has("a"), true);
  assert.equal(cache.peek("a"), undefined);
  assert.equal(cache.get("b"), undefined);
  cache.set("b", undefined);
  assert.equal(cache.delete("a"), false);
  assert.equal(cache.delete("b"), true);
  assert.equal(cache.delete("b"), false);
  cache.clear();
  cache.clear();
  assert.deepEqual(cache.stats(), { capacity: 1, size: 0, hits: 1, misses: 1, evictions: 1 });
  assert.equal(createLruCache(3.9).stats().capacity, 3);
  for (const capacity of [NaN, Infinity, -Infinity]) {
    assert.throws(() => createLruCache(capacity), RangeError);
  }
  for (const maxEntries of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => createLruCache({ maxEntries }), RangeError);
  }
  for (const maxWeight of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => createLruCache({ maxEntries: 1, maxWeight }), RangeError);
  }
});

void test("keeps peeks cold and survives sustained churn", () => {
  const cache = createLruCache<number, number>(32);
  for (let i = 0; i < 80_000; i++) {
    cache.set(i, i);
    assert.equal(cache.get(i), i);
    if (i >= 32) {
      assert.equal(cache.peek(i - 32), undefined);
    }
  }
  assert.equal(cache.stats().evictions, 80_000 - 32);
  assert.equal(cache.peek(80_000 - 32), 80_000 - 32);
  cache.set(80_000, 80_000);
  assert.equal(cache.has(80_000 - 32), false);
});

void test("applies both limits with zero weights and exact safe integer accounting", () => {
  const maxWeight = Number.MAX_SAFE_INTEGER;
  const cache = createLruCache<string, number>({ maxEntries: 3, maxWeight, weight: (n) => n });
  cache.set("a", maxWeight - 1);
  cache.set("b", 1);
  cache.set("c", 1);
  assert.equal(cache.has("a"), false);
  assert.equal(cache.stats().weight, 2);

  const zero = createLruCache<number, number>({ maxEntries: 2, maxWeight: 0, weight: () => 0 });
  zero.set(1, 1);
  zero.set(2, 2);
  zero.set(3, 3);
  assert.equal(zero.has(1), false);
  assert.partialDeepStrictEqual(zero.stats(), { weight: 0, maxWeight: 0, size: 2, evictions: 1 });
});

void test("disposes once per owned value and reweighs a promoted replacement", () => {
  const events: [number, LruRemovalReason, string][] = [];
  const cache = createLruCache<string, { bytes: number }>({
    maxEntries: 3,
    maxWeight: 8,
    weight: (resource) => resource.bytes,
    dispose: (resource, reason, key) => {
      events.push([resource.bytes, reason, key]);
    },
  });
  const shared = { bytes: 2 };
  cache.set("a", shared);
  cache.set("b", shared);
  cache.set("c", { bytes: 3 });
  shared.bytes = 6;
  cache.set("a", shared);
  assert.deepEqual(events, [[3, "evict", "c"]]);
  assert.equal(cache.has("b"), false);
  assert.equal(cache.get("a"), shared);
  assert.partialDeepStrictEqual(cache.stats(), { weight: 6, evictions: 2 });
  cache.set("a", { bytes: 1 });
  assert.equal(cache.delete("a"), true);
  cache.set("b", { bytes: 8 });
  cache.clear();
  cache.clear();
  assert.deepEqual(events, [
    [3, "evict", "c"],
    [6, "replace", "a"],
    [1, "delete", "a"],
    [8, "clear", "b"],
  ]);
});

void test("rejects before taking ownership and commits before handling disposal failures", () => {
  const events: (number | undefined)[] = [];
  const cache = createLruCache<string, number | undefined>({
    maxEntries: 4,
    maxWeight: 4,
    weight: (n) => {
      if (n === 99) throw new Error("measurement failed");

      return n ?? 1;
    },
    dispose: (n) => {
      assert.ok(cache.stats().weight <= 4);
      events.push(n);
      throw new Error(String(n));
    },
  });
  cache.set("one", 1);
  cache.set("two", 2);
  for (const weight of [-1, 0.1, NaN, Infinity, 5]) {
    assert.throws(() => cache.set("one", weight), RangeError);
  }
  assert.throws(() => cache.set("one", 99), /measurement failed/);
  assert.equal(cache.peek("one"), 1);
  assert.equal(cache.stats().weight, 3);
  assert.deepEqual(events, []);
  assert.throws(() => cache.set("three", 4), AggregateError);
  assert.partialDeepStrictEqual(cache.stats(), { weight: 4, size: 1, evictions: 2 });
  assert.deepEqual(events, [1, 2]);
  assert.throws(() => cache.delete("three"), AggregateError);
  assert.equal(cache.delete("three"), false);
  cache.set("a", undefined);
  cache.set("b", undefined);
  cache.set("c", 3);
  assert.equal(cache.has("a"), false);
  assert.equal(cache.get("b"), undefined);
  assert.throws(() => cache.clear(), AggregateError);
  cache.clear();
  assert.partialDeepStrictEqual(cache.stats(), { weight: 0, size: 0, hits: 1, evictions: 3 });
  assert.deepEqual(events, [1, 2, 4, 3, undefined]);
});

void test("guards state-changing reentry from the weight and disposal callbacks", () => {
  const cache = createLruCache<string, number>({
    maxEntries: 2,
    weight: (n) => {
      if (n === 0) cache.clear();

      return n;
    },
    dispose: () => {
      assert.equal(cache.peek("one"), undefined);
      assert.throws(() => cache.get("one"), /Cannot mutate/);
      assert.throws(() => cache.set("nested", 1), /Cannot mutate/);
    },
  });
  cache.set("one", 1);
  assert.throws(() => cache.set("one", 0), /Cannot mutate/);
  assert.equal(cache.get("one"), 1);
  assert.equal(cache.delete("one"), true);
  cache.set("two", 2);
  assert.equal(cache.stats().weight, 2);
});

void test("matches an ordered reference Map across seeded traces", () => {
  const maxEntries = 8;
  const maxWeight = 22;
  const object = {};
  const keys = [
    0,
    -0,
    NaN,
    "0",
    "__proto__",
    "constructor",
    undefined,
    object,
    {},
    ...Array.from({ length: 10 }, (_, n) => n + 1),
  ];

  for (const seed of [1, 702, 65_537, 1_003_001]) {
    const random = seededRandom(seed);
    const cache = createLruCache<(typeof keys)[number], number | undefined>({
      maxEntries,
      maxWeight,
      weight: (n) => n ?? 1,
    });
    const legacy = createLruCache<(typeof keys)[number], number | undefined>(maxEntries);
    const equivalent = createLruCache<(typeof keys)[number], number | undefined>({ maxEntries });
    const model = new Map<(typeof keys)[number], number | undefined>();
    let hits = 0;
    let misses = 0;
    let evictions = 0;
    const weight = () => [...model.values()].reduce<number>((sum, value) => sum + (value ?? 1), 0);

    for (let i = 0; i < 6_000; i++) {
      const key = keys[random(keys.length)];
      const action = random(25);
      if (action < 12) {
        const value = action === 0 ? undefined : random(9);
        model.delete(key);
        model.set(key, value);
        while (model.size > maxEntries || weight() > maxWeight) {
          for (const oldest of model.keys()) {
            model.delete(oldest);
            evictions += 1;
            break;
          }
        }
        cache.set(key, value);
        legacy.set(key, value);
        equivalent.set(key, value);
      } else if (action < 20) {
        const value = model.get(key);
        if (model.delete(key)) {
          model.set(key, value);
          hits += 1;
        } else {
          misses += 1;
        }
        assert.equal(cache.get(key), value);
        assert.equal(legacy.get(key), equivalent.get(key));
      } else if (action < 24) {
        assert.equal(cache.delete(key), model.delete(key));
        assert.equal(legacy.delete(key), equivalent.delete(key));
      } else {
        model.clear();
        cache.clear();
        legacy.clear();
        equivalent.clear();
      }
      for (const candidate of keys) {
        assert.equal(cache.has(candidate), model.has(candidate));
        assert.equal(cache.peek(candidate), model.get(candidate));
        assert.equal(legacy.has(candidate), equivalent.has(candidate));
        assert.equal(legacy.peek(candidate), equivalent.peek(candidate));
      }
      assert.deepEqual(cache.stats(), {
        capacity: maxEntries,
        size: model.size,
        hits,
        misses,
        evictions,
        weight: weight(),
        maxWeight,
      });
      assert.partialDeepStrictEqual(equivalent.stats(), legacy.stats());
    }
  }
});
