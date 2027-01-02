import { attemptSync, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { createLruCache } from "@hullperse/hp_utils/lruCache";
import type {
  LruCacheOptions,
  LruRemovalReason,
  WeightedLruCache,
} from "@hullperse/hp_utils/lruCache";
import type {
  LeasedLruCache,
  WeightedLruEntry,
  WeightedLruLease,
  WeightedLruStats,
} from "@/types/core/cache";

/**
 * Adds lease-protected disposal to the shared weighted LRU cache.
 * @param options Shared cache limits, weight, and disposal options.
 * @returns A weighted LRU cache with `acquire` and `setLeased` lease methods.
 */
export function createWeightedLru<K, V>(options: LruCacheOptions<K, V>): LeasedLruCache<K, V> {
  const disposeValue = options.dispose;
  const maxWeight = options.maxWeight ?? Number.MAX_SAFE_INTEGER;
  let activeLeases = 0;
  let disposals = 0;

  const finalize = (entry: WeightedLruEntry<K, V>): void => {
    if (disposeValue === undefined || entry.disposed) return;

    entry.disposed = true;
    const removal = entry.removal;

    if (removal === null) return;
    disposals += 1;
    const [, error] = attemptSync(() => disposeValue(entry.value, removal.reason, removal.key));

    if (error) reportBackgroundError("cache.weighted.dispose", error);
  };

  const onRemoved = (entry: WeightedLruEntry<K, V>, reason: LruRemovalReason, key: K): void => {
    entry.removal = { reason, key };

    if (entry.refs === 0) finalize(entry);
  };

  const store: WeightedLruCache<K, WeightedLruEntry<K, V>> = createLruCache<
    K,
    WeightedLruEntry<K, V>
  >({
    maxEntries: options.maxEntries,
    maxWeight: options.maxWeight,
    weight: (entry) => entry.weight,
    dispose: disposeValue ? onRemoved : undefined,
  });

  const measure = (value: V, key: K): number => {
    const weight = options.weight ? options.weight(value, key) : 1;

    if (!Number.isSafeInteger(weight) || weight < 0) {
      throw new RangeError("Cache entry weight must be a nonnegative safe integer");
    }

    return weight;
  };

  const makeLease = (entry: WeightedLruEntry<K, V>): WeightedLruLease<V> => {
    let released = false;

    entry.refs += 1;
    activeLeases += 1;

    return {
      value: entry.value,
      release: () => {
        if (released) return;
        released = true;
        entry.refs -= 1;
        activeLeases -= 1;

        if (entry.refs === 0 && entry.removal !== null) finalize(entry);
      },
    };
  };

  const reinsert = (key: K, entry: WeightedLruEntry<K, V>, weight: number): void => {
    const previousWeight = entry.weight;

    entry.weight = weight;
    const [, error] = attemptSync(() => store.set(key, entry));

    if (error) {
      entry.weight = previousWeight;
      throw error;
    }
  };

  return {
    get(key) {
      return store.get(key)?.value;
    },
    peek(key) {
      return store.peek(key)?.value;
    },
    has(key) {
      return store.has(key);
    },
    acquire(key) {
      const entry = store.get(key);

      return entry ? makeLease(entry) : undefined;
    },
    set(key, value) {
      const weight = measure(value, key);

      if (weight > maxWeight) {
        throw new RangeError(
          "Cache entry weight must be a nonnegative safe integer within maxWeight",
        );
      }

      const existing = store.peek(key);

      if (existing && existing.value === value) {
        reinsert(key, existing, weight);

        return;
      }

      store.set(key, {
        value,
        weight,
        refs: 0,
        disposed: false,
        removal: null,
      });
    },
    setLeased(key, value) {
      const weight = measure(value, key);

      if (weight > maxWeight) {
        return makeLease({
          value,
          weight,
          refs: 0,
          disposed: false,
          removal: { reason: "evict", key },
        });
      }

      const existing = store.peek(key);

      if (existing && existing.value === value) {
        reinsert(key, existing, weight);

        return makeLease(existing);
      }

      const entry: WeightedLruEntry<K, V> = {
        value,
        weight,
        refs: 0,
        disposed: false,
        removal: null,
      };

      store.set(key, entry);

      return makeLease(entry);
    },
    delete(key) {
      return store.delete(key);
    },
    clear() {
      store.clear();
    },
    stats(): WeightedLruStats {
      return {
        ...store.stats(),
        leases: activeLeases,
        disposals,
      };
    },
  };
}
