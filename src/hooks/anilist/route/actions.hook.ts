import { useCallback } from "react";

import { useAnilistAuth } from "@/hooks/anilist/auth.hook";
import type { useAnilistRouteState } from "@/hooks/anilist/route/state.hook";
import { ALL_LISTS_ID } from "@/lib/anilist/anilist.group.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { addAnilistFriend, cacheAnilistProfile } from "@/store/anilist.store";
import type {
  AniFriend,
  AniFriendMinimal,
  AniListAnime,
  AniUserProfile,
} from "@/types/anilist/anilist";

export function useAnilistActions(state: ReturnType<typeof useAnilistRouteState>) {
  const {
    setViewedFriend,
    handleCloseModal,
    setCurrentList,
    setPage,
    setSearchTerms,
    clearLocalFilter,
    global,
    handleReset,
    source,
    openAnimeFromLookup,
    showDetail,
    detailFromFilters,
    queryClient,
  } = state;

  const handleDetailsSaved = useCallback<() => void>(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.anilistData() });
  }, [queryClient]);

  const handleAuthSuccess = useAnilistAuth(() => handleCloseModal("auth"));

  const handleAddFriend = useCallback<(profile: AniUserProfile) => void>(
    (profile: AniUserProfile) => {
      addAnilistFriend({
        id: profile.id,
        name: profile.name,
        avatar: profile.avatar,
        added_at: Date.now(),
      });
      cacheAnilistProfile(profile);
    },
    [],
  );

  const handleAddManyFriends = useCallback<(minimal: AniFriendMinimal[]) => void>(
    (minimal: AniFriendMinimal[]) => {
      for (const friend of minimal) addAnilistFriend({ ...friend, added_at: Date.now() });
    },
    [],
  );

  const handleOpenFriend = useCallback<(friend: AniFriend) => void>(
    (friend: AniFriend) => {
      setViewedFriend(friend);
      handleCloseModal("friends");
      setCurrentList(ALL_LISTS_ID);
      setPage(1);
      setSearchTerms("");
      clearLocalFilter();

      if (global) handleReset();
    },
    [
      global,
      handleReset,
      setSearchTerms,
      handleCloseModal,
      clearLocalFilter,
      setPage,
      setCurrentList,
      setViewedFriend,
    ],
  );

  const handleBackToSelf = useCallback<() => void>(() => {
    setViewedFriend(null);
    setCurrentList(ALL_LISTS_ID);
    setPage(1);
  }, [setPage, setCurrentList, setViewedFriend]);

  const handleSelectAnime = useCallback<(anime: AniListAnime) => void>(
    (anime: AniListAnime) => {
      if (!anime) return;

      if (source.mode === "friend") {
        openAnimeFromLookup(anime.animeId);

        return;
      }

      showDetail(anime, detailFromFilters);
    },
    [detailFromFilters, openAnimeFromLookup, showDetail, source.mode],
  );

  return {
    handleDetailsSaved,
    handleAuthSuccess,
    handleAddFriend,
    handleAddManyFriends,
    handleOpenFriend,
    handleBackToSelf,
    handleSelectAnime,
  };
}
