import { useCell } from "@hullperse/hp_utils/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getMangaCachedDetails, mangaLibraryKey, refreshMangaChapters } from "@/api/manga.api";
import type { MangaSource } from "@/api/manga.api";
import { QUERY_PRESETS } from "@/config/system/query.config";
import { retryMangaRead } from "@/lib/manga/source.retry.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { MangaLibDomain } from "@/types/ui/settings";

function cachedDetailsKey(
  source: MangaSource,
  id: string,
): readonly ["manga", "cached", MangaSource, string] {
  return ["manga", "cached", source, id];
}

export function useMangaDetailData(source: MangaSource, id: string, nsfw: boolean) {
  const client = useQueryClient();
  const requestDomain = useCell(settingsAtoms.mangaLibRequestDomain);
  const detailsKey: readonly [
    "manga",
    "details",
    MangaSource,
    string,
    boolean,
    MangaLibDomain | null,
  ] = ["manga", "details", source, id, nsfw, source === "mangalib" ? requestDomain : null];
  const cachedKey = cachedDetailsKey(source, id);
  const cached = useQuery({
    queryKey: cachedKey,
    queryFn: () => getMangaCachedDetails(source, id),
    ...QUERY_PRESETS.static,
    retry: false,
  });
  const fresh = useQuery({
    queryKey: detailsKey,
    queryFn: async () => {
      const result = await refreshMangaChapters(source, id, nsfw);
      client.setQueryData(cachedDetailsKey(source, id), result);
      await client.invalidateQueries({ queryKey: mangaLibraryKey });

      return result;
    },
    ...QUERY_PRESETS.slow,
    retry: retryMangaRead,
  });
  const refresh = useMutation({
    mutationFn: () => refreshMangaChapters(source, id, nsfw),
    onSuccess: async (result) => {
      client.setQueryData(detailsKey, result);
      client.setQueryData(cachedKey, result);
      await client.invalidateQueries({ queryKey: mangaLibraryKey });
    },
  });
  const fallback = cached.data;
  const data =
    fresh.data ??
    (source === "ranobelib" && !nsfw && fallback?.title.rating === "pornographic"
      ? undefined
      : fallback) ??
    undefined;

  return {
    data,
    error: fresh.error,
    isPending: !data && (fresh.isPending || cached.isPending),
    refetch: fresh.refetch,
    refresh,
  };
}
