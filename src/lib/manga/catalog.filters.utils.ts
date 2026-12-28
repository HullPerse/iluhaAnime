import { isKeyOf } from "@hullperse/hp_utils/is";
import type { ExclusiveFilterKey } from "@/types/manga/catalog.filters";

export type { ExclusiveFilterKey };
import type { MangaCatalogFilters } from "@/types/manga/catalog";

const ARRAY_KEYS: readonly [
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
] = [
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
];

export const EXCLUSIVE_PARTNERS: Record<
  "genres" | "genresExclude" | "tags" | "tagsExclude",
  "genres" | "genresExclude" | "tags" | "tagsExclude"
> = {
  genres: "genresExclude",
  genresExclude: "genres",
  tags: "tagsExclude",
  tagsExclude: "tags",
};

export function isExclusiveFilterKey(key: string): key is ExclusiveFilterKey {
  return isKeyOf(key, EXCLUSIVE_PARTNERS);
}

/**
 * Keeps include and exclude sets disjoint: values moved into `key` are dropped
 * from its partner, so one genre or tag can never be both required and banned.
 */
export function setExclusiveFilter(
  filters: MangaCatalogFilters,
  key: ExclusiveFilterKey,
  next: string[],
): MangaCatalogFilters {
  const partner = EXCLUSIVE_PARTNERS[key];
  const nextSet = new Set(next);
  const remaining = (filters[partner] ?? []).filter((id) => !nextSet.has(id));

  return { ...filters, [key]: next, [partner]: remaining };
}

export function activeCatalogCnt(filters: MangaCatalogFilters): number {
  let count = ARRAY_KEYS.filter((key) => (filters[key]?.length ?? 0) > 0).length;

  if (filters.yearMin !== undefined || filters.yearMax !== undefined) count += 1;

  if (filters.chaptersMin !== undefined || filters.chaptersMax !== undefined) count += 1;

  if (filters.ratingMin !== undefined || filters.ratingMax !== undefined) count += 1;

  return count;
}
