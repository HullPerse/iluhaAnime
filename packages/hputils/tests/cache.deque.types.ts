import { createIndexedDeque } from "@hullperse/hp_utils/indexedDeque";
import { createLruCache } from "@hullperse/hp_utils/lruCache";
import type {
  IndexedDeque,
  LruCache,
  LruCacheOptions,
  WeightedLruCacheStats,
} from "@hullperse/hp_utils/types";

export function checkPublicTypes(bitmap: ImageBitmap): void {
  const numeric: LruCache<string, boolean> = createLruCache<string, boolean>(32);
  const options: LruCacheOptions<string, ImageBitmap> = {
    maxEntries: 30,
    maxWeight: 64 * 1024 * 1024,
    weight: (image, key) => image.width * image.height * 4 + key.length,
    dispose: (image, reason, key) => {
      const cause: "evict" | "replace" | "delete" | "clear" = reason;
      if (cause && key) image.close();
    },
  };
  const weighted = createLruCache(options);
  const stats: WeightedLruCacheStats = weighted.stats();
  const deque: IndexedDeque<string, ImageBitmap> = createIndexedDeque<string, ImageBitmap>();
  numeric.set("ready", true);
  weighted.set("frame", bitmap);
  deque.pushBack("frame", bitmap);
  const pair: readonly [string, ImageBitmap] | undefined = deque.popFront();
  if (pair && stats.weight > 0) weighted.peek(pair[0]);

  // @ts-expect-error Legacy stats preserve their original shape.
  Number(numeric.stats().weight);
  // @ts-expect-error Keys retain their generic type.
  weighted.set(1, bitmap);
  // @ts-expect-error Values retain their generic type.
  deque.pushFront("frame", false);
  // @ts-expect-error Callback weight must be numeric.
  createLruCache({ maxEntries: 10, weight: () => "heavy" });
}
