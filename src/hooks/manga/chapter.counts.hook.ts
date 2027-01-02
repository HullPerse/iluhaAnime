import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { getMangaSearchMeta } from "@/api/manga.api";
import type { MangaHit, MangaSource } from "@/api/manga.api";

const EMPTY_CHAPTER_COUNTS: ReadonlyMap<string, number> = new Map();

export function useMangaChapterCounts(
  source: MangaSource,
  hits: readonly MangaHit[] | undefined,
): ReadonlyMap<string, number> {
  const missing = useMemo<string[]>(
    () => (hits ?? []).filter((hit) => hit.chapters == null).map((hit) => hit.id),
    [hits],
  );
  const queryKey = useMemo<readonly ["manga", "chapters", MangaSource, string[]]>(
    () => ["manga", "chapters", source, missing],
    [missing, source],
  );
  const counts = useQuery({
    queryKey,
    queryFn: () => getMangaSearchMeta(source, missing),
    enabled:
      (source === "mangalib" || source === "mangadex" || source === "wamanga") &&
      missing.length > 0,
    staleTime: 10 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  return useMemo<ReadonlyMap<string, number>>(
    () =>
      counts.data && counts.data.length > 0
        ? new Map(counts.data.map((row) => [row.id, row.chapters]))
        : EMPTY_CHAPTER_COUNTS,
    [counts.data],
  );
}
