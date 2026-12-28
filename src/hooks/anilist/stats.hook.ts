import { toError } from "@hullperse/hp_utils/attempt";
import { useCell } from "@hullperse/hp_utils/react";
import { anilistMangaMode } from "@/store/anilist.manga.store";
import { useCallback } from "react";

import { anilistApi } from "@/api/anilist.api";
import { useAppQuery } from "@/hooks/app.query.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import type { AniListStatistics } from "@/types/anilist/anilist";

function messageOf(error: unknown): string | null {
  if (error == null) return null;

  return toError(error).message;
}

export function useAnilistStatistics(userId: number | null) {
  const manga = useCell(anilistMangaMode);
  const query = useAppQuery<AniListStatistics>("slow", {
    queryKey: [...queryKeys.anilistStatistics(userId), manga],
    enabled: userId != null,
    queryFn: () => anilistApi.getStatistics(userId ?? 0, manga ? "MANGA" : "ANIME"),
  });
  const retry = useCallback<() => void>(() => {
    ignore(query.refetch());
  }, [query]);

  return {
    statistics: query.data ?? null,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: messageOf(query.error),
    updatedAt: query.dataUpdatedAt,
    retry,
  };
}
