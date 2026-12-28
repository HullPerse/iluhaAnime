import type { CacheStats, RemoteImageStats } from "@/types/core/stats";

export type { CacheStats, RemoteImageStats } from "@/types/core/stats";

export interface SummaryStorage {
  images: RemoteImageStats;
  mangaCache: RemoteImageStats;
  anilistCache: CacheStats;
  videoCache: CacheStats;
}
