import { queryOptions } from "@tanstack/react-query";

import { searchManga } from "@/api/manga.api";
import type { MangaPersonSearch, MangaSource } from "@/api/manga.api";
import { mangaSourceReadRetry } from "@/lib/manga/sourceRetry.utils";
import { settingsAtoms } from "@/store/settings.store";

export function catalogQuery(
  source: MangaSource,
  query: string,
  page: number,
  nsfw: boolean,
  showRx: boolean,
  person: MangaPersonSearch | null = null,
  limit?: number
) {
  return queryOptions({
    queryKey: [
      "manga",
      "catalog",
      source,
      query,
      page,
      nsfw,
      showRx,
      person?.role ?? null,
      person?.key ?? null,
      person?.source ?? null,
      limit ?? null,
      source === "mangalib" ? settingsAtoms.mangaLibRequestDomain.get() : null,
    ],
    queryFn: () => searchManga(source, query, page, nsfw, showRx, person, limit),
    staleTime: 60_000,
    retry: mangaSourceReadRetry(source),
    refetchOnWindowFocus: false,
  });
}
