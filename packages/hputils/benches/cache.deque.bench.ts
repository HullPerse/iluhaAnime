import { createIndexedDeque } from "@hullperse/hp_utils/indexedDeque";
import { createLruCache } from "@hullperse/hp_utils/lruCache";
import type { LruCacheStats } from "@hullperse/hp_utils/types";
import { seededRandom } from "../tests/random.fixture.ts";
import { createLegacyLru, createReuseLru } from "./lru.legacy.ts";
import { createMapOnlyLru, createSentinelLru } from "./lru.variants.ts";
import { createArrayQueue, createRingQueue } from "./queue.variants.ts";
import type { BenchQueue } from "./queue.variants.ts";

const sizes = [32, 128, 500, 5000, 10000];
const rounds = 5;
const blocks = 32;
const blockSize = 1024;
interface Cache {
  get: (key: number) => number | undefined;
  set: (key: number, value: number) => void;
  delete: (key: number) => boolean;
  stats: () => LruCacheStats;
}
type Workload = "mixed" | "tail hits" | "churn" | "fifo" | "cancel/promote";

interface Case<T> {
  name: string;
  create: (size: number) => T;
}

interface HeapProbe {
  collect: () => void;
  read: () => number;
}

const cacheVariants: Case<Cache>[] = [
  { name: "legacy", create: (size) => createLegacyLru(size) },
  { name: "v2", create: (size) => createLruCache(size) },
  { name: "map-only", create: (size) => createMapOnlyLru(size) },
  { name: "reuse candidate", create: (size) => createReuseLru(size) },
  { name: "sentinel candidate", create: createSentinelLru },
  {
    name: "v2 weighted",
    create: (size) => createLruCache({ maxEntries: size, maxWeight: size, weight: () => 1 }),
  },
];
const queueVariants: Case<BenchQueue>[] = [
  { name: "array", create: createArrayQueue },
  { name: "ring", create: createRingQueue },
  { name: "indexed deque", create: createIndexedDeque },
];

function quantile(values: number[], quantile: number): number {
  const ordered = values.toSorted((a, b) => a - b);

  return ordered[Math.ceil(ordered.length * quantile) - 1];
}

function runCases<T>(
  size: number,
  workload: Workload,
  variants: Case<T>[],
  setup: (item: T, size: number) => void,
  blocksRun: (item: T, offset: number, length: number) => number,
  verify: (item: T) => string,
) {
  const timed = variants.map(({ name }) => ({
    name,
    runs: new Array<{ throughput: number; p50: number; p95: number }>(),
  }));
  let expected: string | undefined;
  for (let round = -1; round < rounds; round++) {
    for (let index = 0; index < variants.length; index++) {
      const variant = (index + Math.max(0, round)) % variants.length;
      const item = variants[variant].create(size);
      setup(item, size);
      let checksum = 0;
      let totalMs = 0;
      const elapsed: number[] = [];
      for (let block = 0; block < blocks; block++) {
        const start = performance.now();
        checksum = (checksum + blocksRun(item, block * blockSize, blockSize)) | 0;
        const ms = performance.now() - start;
        elapsed.push((ms * 1e6) / blockSize);
        totalMs += ms;
      }
      const signature = `${checksum}:${verify(item)}`;
      expected ??= signature;
      if (expected !== signature) {
        throw new Error(
          `Workload mismatch at ${size} in ${workload} for ${variants[variant].name}`,
        );
      }
      if (round >= 0) {
        timed[variant].runs.push({
          throughput: (blocks * blockSize * 1000) / totalMs,
          p50: quantile(elapsed, 0.5),
          p95: quantile(elapsed, 0.95),
        });
      }
    }
  }

  return timed.map(({ name, runs }) => ({
    size,
    workload,
    variant: name,
    opsPerSecond: quantile(
      runs.map((run) => run.throughput),
      0.5,
    ),
    p50NsPerStep: quantile(
      runs.map((run) => run.p50),
      0.5,
    ),
    p95NsPerStep: quantile(
      runs.map((run) => run.p95),
      0.5,
    ),
    rounds: runs,
  }));
}

function fillCache(cache: Cache, size: number): void {
  for (let key = 0; key < size; key++) cache.set(key, key);
}

function fillQueue(queue: BenchQueue, size: number): void {
  for (let key = 0; key < size; key++) queue.pushBack(key, key);
}

function cacheTrace(size: number, workload: Workload) {
  const random = seededRandom(42);
  const keys = new Uint32Array(blocks * blockSize);
  const actions = new Uint8Array(keys.length);
  for (let i = 0; i < keys.length; i++) {
    if (workload === "tail hits") {
      keys[i] = size - 1;
    } else if (workload === "churn") {
      keys[i] = size + i;
      actions[i] = 1;
    } else {
      keys[i] = random(size * 2);
      const n = random(100);
      if (n >= 70 && n < 95) actions[i] = 1;
      else if (n >= 95) actions[i] = 2;
    }
  }

  return (cache: Cache, offset: number, length: number) => {
    let checksum = 0;
    for (let i = offset; i < offset + length; i++) {
      const key = keys[i];
      const action = actions[i];
      if (action === 0) checksum = (checksum + (cache.get(key) ?? -1)) | 0;
      else if (action === 1) cache.set(key, i);
      else if (cache.delete(key)) checksum = (checksum + 1) | 0;
    }

    return checksum;
  };
}

function queueTrace(size: number, workload: Workload) {
  const random = seededRandom(73);
  const keys = new Uint32Array(blocks * blockSize);
  const actions = new Uint8Array(keys.length);
  if (workload !== "fifo") {
    for (let i = 0; i < keys.length; i++) {
      const n = random(100);
      if (n >= 70 && n < 90) actions[i] = 1;
      else if (n >= 90) actions[i] = 2;
      keys[i] = Math.max(0, i - size) + random(Math.min(size * 2, i + size));
    }
  }

  return (queue: BenchQueue, offset: number, length: number) => {
    let checksum = 0;
    for (let i = offset; i < offset + length; i++) {
      const action = actions[i];
      if (action === 1) {
        if (queue.moveToFront(keys[i])) checksum = (checksum + 1) | 0;
      } else {
        const removed = action === 0 ? queue.popFront() : queue.remove(keys[i]);
        if (removed) {
          checksum = (checksum + removed[1]) | 0;
          queue.pushBack(size + i, size + i);
        }
      }
    }

    return checksum;
  };
}

function verifyCache(cache: Cache): string {
  const { capacity, size, hits, misses, evictions } = cache.stats();

  return [capacity, size, hits, misses, evictions].join(",");
}

function verifyQueue(queue: BenchQueue): string {
  let hash = 0;
  let count = 0;
  for (let entry = queue.popFront(); entry; entry = queue.popFront()) {
    hash = Math.imul(hash ^ entry[0], 16_777_619);
    count += 1;
  }

  return `${count},${hash}`;
}

function retained<T>(
  variants: Case<T>[],
  size: number,
  fill: (item: T, size: number) => void,
  heap: HeapProbe,
) {
  const copies = Math.ceil(80_000 / size);
  const alive = new Array<T | null>(copies).fill(null);

  return variants.map(({ name, create }) => {
    const samples = new Array<number>();
    for (let repeat = 0; repeat < 3; repeat++) {
      alive.fill(null);
      heap.collect();
      const before = heap.read();
      for (let i = 0; i < copies; i++) {
        const item = create(size);
        fill(item, size);
        alive[i] = item;
      }
      heap.collect();
      samples.push((heap.read() - before) / copies);
    }
    alive.fill(null);

    return { size, variant: name, bytesPerFullContainer: quantile(samples, 0.5), samples };
  });
}

export function runBenchmarks(runtime: string, heap?: HeapProbe) {
  const cacheWorkloads: Workload[] = ["mixed", "tail hits", "churn"];
  const queueWorkloads: Workload[] = ["fifo", "cancel/promote"];
  const lru = sizes.flatMap((size) =>
    cacheWorkloads.flatMap((workload) =>
      runCases(size, workload, cacheVariants, fillCache, cacheTrace(size, workload), verifyCache),
    ),
  );
  const deque = sizes.flatMap((size) =>
    queueWorkloads.flatMap((workload) =>
      runCases(size, workload, queueVariants, fillQueue, queueTrace(size, workload), verifyQueue),
    ),
  );
  const retainedBytes = heap
    ? sizes.flatMap((size) => [
        ...retained(cacheVariants, size, fillCache, heap),
        ...retained(queueVariants, size, fillQueue, heap),
      ])
    : [];

  return { runtime, rounds, blocks, blockSize, lru, deque, retainedBytes };
}
