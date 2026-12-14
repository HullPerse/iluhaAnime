import { queryOptions } from "@tanstack/react-query";

import { fetchMangaCatalog, getMangaCatalogFilters } from "@/api/manga.api";
import type { MangaSource } from "@/api/manga.api";
import { mangaSourceReadRetry } from "@/lib/manga/sourceRetry.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { MangaCatalogFilters } from "@/types/manga/catalog";

const requestDomain = (source: MangaSource) =>
  source === "mangalib" ? settingsAtoms.mangaLibRequestDomain.get() : null;

const FILTER_METADATA_TTL = 24 * 60 * 60_000;

export function catalogFiltersQuery(source: MangaSource, nsfw: boolean, showRx: boolean) {
  return queryOptions({
    queryKey: ["manga", "catalog", "filters", source, nsfw, showRx, requestDomain(source)],
    queryFn: () => getMangaCatalogFilters(source),
    staleTime: FILTER_METADATA_TTL,
    gcTime: FILTER_METADATA_TTL,
    retry: mangaSourceReadRetry(source),
    refetchOnWindowFocus: false,
  });
}

export function catalogBrowseQuery(
  source: MangaSource,
  query: string,
  page: number,
  filters: MangaCatalogFilters,
  nsfw: boolean,
  showRx: boolean
) {
  return queryOptions({
    queryKey: [
      "manga",
      "catalog",
      "browse",
      source,
      query,
      page,
      filters,
      nsfw,
      showRx,
      requestDomain(source),
    ],
    queryFn: () => fetchMangaCatalog(source, query, page, filters),
    staleTime: 60_000,
    retry: mangaSourceReadRetry(source),
    refetchOnWindowFocus: false,
  });
}
