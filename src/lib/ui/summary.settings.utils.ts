import type { CacheStats } from "@/types/core/stats";

export function cacheRate(stats: CacheStats): number {
  const total = stats.hits + stats.misses;

  return total === 0 ? 0 : Math.round((stats.hits / total) * 100);
}
