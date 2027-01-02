# LRU cache and indexed deque

Import the factories from `@hullperse/hp_utils/lruCache` and `@hullperse/hp_utils/indexedDeque`. Public types are also exported by `@hullperse/hp_utils/types`.

## LRU cache

`createLruCache<K, V>(capacity)` keeps the original count-only contract. A finite numeric capacity is rounded down and clamped to at least one. Its statistics include `capacity`, `size`, `hits`, `misses`, and `evictions`.

```ts
import { createLruCache } from "@hullperse/hp_utils/lruCache";

const maxBytes = 64 * 1024 * 1024;
const bitmapBytes = (bitmap: ImageBitmap) => bitmap.width * bitmap.height * 4;

const cache = createLruCache<string, ImageBitmap>({
  maxEntries: 30,
  maxWeight: maxBytes,
  weight: bitmapBytes,
  dispose: (bitmap) => bitmap.close(),
});

function rememberBitmap(key: string, bitmap: ImageBitmap): boolean {
  const bytes = bitmapBytes(bitmap);
  if (!Number.isSafeInteger(bytes) || bytes > maxBytes) return false;

  cache.set(key, bitmap);
  return true;
}
```

Pass a bitmap you own exclusively to this helper. A false result leaves it with the caller for immediate use and cleanup. After a successful call, the cache owns it. A synchronous draw can borrow a cached bitmap until the next cache mutation. Track the lifetime explicitly if a borrow spans asynchronous work.

- With options, `maxEntries` must be a positive safe integer. `maxWeight` and each measured weight must be nonnegative safe integers. Their defaults are `Number.MAX_SAFE_INTEGER` and one per entry, respectively. Options-based statistics add `weight` and `maxWeight`.
- `set` measures weight before changing the cache and promotes the key on success. A weight error or an entry larger than the entire budget leaves membership, recency, counters, and ownership unchanged. The caller still owns a rejected value. When a value changes size in place, call `set` again to update its recorded weight.
- `get` updates recency and hit/miss counters. Use `has` to distinguish a stored `undefined` from a miss. `peek` and `has` leave recency and counters unchanged. Each entry removed to meet a budget counts as one eviction, including evictions triggered by replacement. Clear preserves cumulative counters.
- When a disposer is supplied, successful insertion transfers ownership to the cache. Aliases under multiple keys in this cache share ownership by Map value equality, with a separate weight charge per key. A same-value update keeps ownership. The last removal supplies its key and reason to the disposer. Keep active borrows or cross-cache ownership in the consumer and defer final cleanup until those references expire.
- Disposers run synchronously after the operation commits. A replacement is reported before budget evictions, which run least-recent first. A clear also processes entries least-recent first. If cleanup throws, the cache attempts all disposals and reports their failures in an `AggregateError`. Ownership has already transferred or ended when this error is reported. Cleanup is attempted once for that period of ownership.
- Weight and disposal callbacks may inspect the cache using `peek`, `has`, and `stats`. Reentrant `get`, `set`, `delete`, and `clear` on the same cache throw because they change state.

## Indexed deque

```ts
import { createIndexedDeque } from "@hullperse/hp_utils/indexedDeque";

type Task = { id: string; url: string };

const pending = createIndexedDeque<string, Task>();
pending.pushBack("cover", { id: "cover", url: "/images/cover.webp" });
pending.pushBack("avatar", { id: "avatar", url: "/images/avatar.webp" });

pending.moveToFront("avatar");
const cancelled = pending.remove("cover");
const next = pending.popFront(); // The promoted avatar task.
```

Keys use Map equality. A duplicate push stores the new value and moves that key to the requested end. A successful move returns `true`, including a move to the end the key already occupies. Keyed operations and operations on either end are expected O(1). The iterator walks front to back in O(n). Value-only updates can be observed at the key's next yield. A change to membership or order invalidates active iterators, which throw on their next step.

`remove`, `peekFront`, `peekBack`, `popFront`, and `popBack` return readonly `[key, value]` pairs or `undefined` when absent. Transfer a task by removing its entry from the source and pushing the pair into the destination. Check destination membership first when its existing entry should take precedence.

## Choosing a queue

| Structure     | Prefer it for                                                                                              | Cost to consider                                                                                                                      |
| ------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Indexed deque | Pending jobs keyed by ID, with frequent cancellation, promotion, or removal at either end                  | The Map and linked nodes add retained memory and an allocation per new entry. Scan the deque for bulk predicates.                     |
| Ring buffer   | A busy FIFO pipeline with predictable capacity and end-only operations, such as a stream of samples        | Choose an explicit overflow policy. Finding or reordering an arbitrary key takes a scan unless there is a separate index.             |
| Array         | Small queues, short-lived batches, numeric index access, and workloads that mostly append, pop, or iterate | Front removal and insertion in the middle can shift elements. Measure those operations at the queue lengths your application reaches. |

The package benchmarks cover FIFO and a mix of cancellation and priority changes. At 5,000 queued items the ring buffer led the FIFO trace, and the indexed deque led the keyed trace in both Bun and browser V8. Use the actual queue depth, operation mix, and memory budget when choosing. The implementations under `benches/` are comparison fixtures.

## Verification

Run from the repository root.

```sh
bun test packages/hputils/tests
bun run tsc --noEmit -p packages/hputils/tsconfig.json
vp lint packages/hputils
```

The benchmark inputs, fixtures, and runners are under `packages/hputils/benches/`.
