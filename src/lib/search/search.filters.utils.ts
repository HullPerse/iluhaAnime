import type { ParsedSearchQuery } from "@/types/search/query";
import type { SearchFilters } from "@/types/search/search";

const FILTER_TAG_KEYS: ReadonlySet<string> = new Set([
  "quality",
  "res",
  "codec",
  "lang",
  "seeds",
  "seeders",
  "size",
  "source",
]);

export function countActiveFilters(f: SearchFilters): number {
  let count = 0;

  if (f.minSeeders > 0) count++;

  if (f.hasMagnet) count++;

  if (f.quality !== "all") count++;

  if (f.language !== "all") count++;

  if (f.sizeMin > 0 || f.sizeMax > 0) count++;

  if (f.codec !== "all") count++;

  return count;
}

export function countQueryConstraints(query: ParsedSearchQuery): number {
  const extraOperators = query.operators.filter(
    (operator) => !FILTER_TAG_KEYS.has(operator.key),
  ).length;

  return extraOperators + query.excluded.length;
}
