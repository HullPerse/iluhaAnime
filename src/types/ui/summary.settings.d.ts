export interface RemoteImageStats {
  count: number;
  bytes: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
}

export interface SummaryStorage {
  images: RemoteImageStats;
  mangaCache: RemoteImageStats;
  anilistCache: CacheStats;
  videoCache: CacheStats;
}
