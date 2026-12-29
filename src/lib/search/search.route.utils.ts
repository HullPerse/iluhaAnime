import { SOURCE_INFOS } from "@/config/search/search.sources.config";
import type { Source } from "@/types/search/search";
import { isOneOf } from "@hullperse/hp_utils/is";

const SOURCE_IDS: readonly Source[] = SOURCE_INFOS.map((info) => info.value);

export function isSearchSource(value: string): value is Source {
  return isOneOf(value, SOURCE_IDS);
}

export function resolveInitialSource(visibleSources: string[], defaultSource: string): Source {
  if (isSearchSource(defaultSource) && visibleSources.includes(defaultSource)) {
    return defaultSource;
  }

  return visibleSources.find(isSearchSource) ?? SOURCE_IDS[0] ?? "rutracker";
}

export function isPagedSearchSource(source: Source): boolean {
  return source === "nyaa" || source === "nekobt" || source === "sukebei";
}

export function serverSideSortSource(source: Source): boolean {
  return source === "nyaa" || source === "sukebei";
}
