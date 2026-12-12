import type { MangaCatalogFilters } from "@/types/manga/catalog";

const ARRAY_KEYS = [
  "types",
  "statuses",
  "scanlateStatus",
  "genres",
  "genresExclude",
  "tags",
  "tagsExclude",
  "demographics",
  "contentRatings",
  "translatedLanguages",
  "countries",
  "formats",
] as const;

export const EXCLUSIVE_PARTNERS = {
  genres: "genresExclude",
  genresExclude: "genres",
  tags: "tagsExclude",
  tagsExclude: "tags",
} as const;

export type ExclusiveFilterKey = keyof typeof EXCLUSIVE_PARTNERS;

export function isExclusiveFilterKey(key: string): key is ExclusiveFilterKey {
  return key in EXCLUSIVE_PARTNERS;
}

/**
 * Keeps include and exclude sets disjoint: values moved into `key` are dropped
 * from its partner, so one genre or tag can never be both required and banned.
 */
export function setExclusiveFilter(
  filters: MangaCatalogFilters,
  key: ExclusiveFilterKey,
  next: string[]
): MangaCatalogFilters {
  const partner = EXCLUSIVE_PARTNERS[key];
  const remaining = (filters[partner] ?? []).filter((id) => !next.includes(id));

  return { ...filters, [key]: next, [partner]: remaining };
}

export function activeCatalogFilterCount(filters: MangaCatalogFilters): number {
  let count = ARRAY_KEYS.filter((key) => (filters[key]?.length ?? 0) > 0).length;

  if (filters.yearMin !== undefined || filters.yearMax !== undefined) count += 1;

  if (filters.chaptersMin !== undefined || filters.chaptersMax !== undefined) count += 1;

  if (filters.ratingMin !== undefined || filters.ratingMax !== undefined) count += 1;

  return count;
}
