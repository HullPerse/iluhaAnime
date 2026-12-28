import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef } from "react";

import { anilistApi } from "@/api/anilist.api";
import { useOptimisticSave } from "@/hooks/optimistic.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { tr } from "@/lib/locale/i18n.utils";
import { anilistMangaMode } from "@/store/anilist.manga.store";
import { addNotification } from "@/store/notification.store";
import type { AnilistRouteData, FavouriteAnime } from "@/types/anilist/anilist";
import type { FavouriteChange } from "@/types/anilist/favourite";
import type { OptimisticMutationOptions } from "@/types/core/optimistic";
import { attempt } from "@hullperse/hp_utils/attempt";
import { OptimisticControllerPool } from "@hullperse/hp_utils/optimistic";
import type { OptimisticMutationCache } from "@hullperse/hp_utils/optimistic";

const favouritePool = new OptimisticControllerPool<FavouriteAnime[], FavouriteChange>();

export function useAnilistFavToggle(): (animeId: number) => Promise<void> {
  const queryClient = useQueryClient();
  const pendingRef = useRef<Set<number>>(new Set());
  const options = useMemo<OptimisticMutationOptions<FavouriteAnime[], FavouriteChange>>(() => {
    const cache: OptimisticMutationCache<FavouriteAnime[]> = {
      read: () => queryClient.getQueryData<AnilistRouteData>(queryKeys.anilistData())?.favourites,
      cancel: () => {
        void queryClient.cancelQueries({ queryKey: queryKeys.anilistData(), exact: true });
      },
      write: (favourites) => {
        queryClient.setQueryData<AnilistRouteData>(queryKeys.anilistData(), (old) =>
          old ? { ...old, favourites } : old,
        );
      },
      invalidate: () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.anilistData(), exact: true });
      },
    };

    return {
      queryKey: queryKeys.anilistData(),
      wait: 0,
      isCurrent: () =>
        queryClient.getQueryData<AnilistRouteData>(queryKeys.anilistData()) !== undefined,
      key: (change) => String(change.animeId),
      apply: (favourites, change) => {
        if (change.favourite) return favourites;

        return favourites.filter((item) => item.id !== change.animeId);
      },
      shouldSend: (favourites, change) =>
        favourites.some((item) => item.id === change.animeId) !== change.favourite,
      save: async (change) => {
        const [updated, error] = await attempt(anilistApi.toggleFavourite(change.animeId));

        if (error) {
          addNotification(tr("anilist.fav.toggle.failed"), "error", error.message);

          throw error;
        }

        return updated;
      },
      cache,
    };
  }, [queryClient]);
  const { change, waitForIdle } = useOptimisticSave<FavouriteAnime[], FavouriteChange>(
    options,
    favouritePool,
  );

  return useCallback<(animeId: number) => Promise<void>>(
    async (animeId: number) => {
      if (pendingRef.current.has(animeId)) return;
      pendingRef.current.add(animeId);

      if (anilistMangaMode.get()) {
        const [, error] = await attempt(anilistApi.toggleMangaFavourite(animeId));
        pendingRef.current.delete(animeId);

        if (error) addNotification(tr("anilist.fav.toggle.failed"), "error", error.message);
        else await queryClient.invalidateQueries({ queryKey: queryKeys.anilistData() });

        return;
      }

      try {
        const previous = queryClient.getQueryData<AnilistRouteData>(queryKeys.anilistData());
        const wasFavourite = previous?.favourites.some((item) => item.id === animeId) ?? false;

        if (wasFavourite) {
          change({ animeId, favourite: false });
          await waitForIdle();

          return;
        }

        const [updated, error] = await attempt(anilistApi.toggleFavourite(animeId));

        if (error) {
          addNotification(tr("anilist.fav.toggle.failed"), "error", error.message);

          return;
        }

        queryClient.setQueryData<AnilistRouteData>(queryKeys.anilistData(), (old) =>
          old ? { ...old, favourites: updated } : old,
        );
      } finally {
        pendingRef.current.delete(animeId);
      }
    },
    [change, queryClient, waitForIdle],
  );
}
