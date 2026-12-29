import { useCallback } from "react";

import { anilistApi } from "@/api/anilist.api";
import { useAnilistDetail } from "@/hooks/anilist/detail.hook";
import { useRandomDiscovery } from "@/hooks/anilist/discovery.hook";
import { useAnilistSource } from "@/hooks/anilist/derived.hook";
import { useAnilistFavToggle } from "@/hooks/anilist/favourite.hook";
import { useFavPeopleToggles } from "@/hooks/anilist/people.hook";
import { useAnilistRandom } from "@/hooks/anilist/random.hook";
import type { useAnilistRouteBase } from "@/hooks/anilist/route/base.hook";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { ignoreTabCycle, stepTabId } from "@/lib/ui/tabs.hotkeys.utils";
import { syncCoverMode } from "@/store/settings.store";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";

export function useAnilistRouteState(base: ReturnType<typeof useAnilistRouteBase>) {
  const { queryClient, setCurrentList, setViewedFriend, handleCloseModal } = base;

  useResolvedHotkeys<"tab-prev" | "tab-next">(
    [
      { id: "tab-prev", chord: "Shift+BracketLeft", repeat: "once", keybindId: "tab.prev" },
      { id: "tab-next", chord: "Shift+BracketRight", repeat: "once", keybindId: "tab.next" },
    ],
    {
      ignore: (event) => ignoreTabCycle(event),
      onAction: (id) => {
        const next = stepTabId(base.listIds, base.currentList, id === "tab-next" ? 1 : -1);

        if (next) base.handleSelectList(next);
      },
    },
  );

  const handleLogout = useCallback<() => Promise<void>>(async () => {
    syncCoverMode(false);
    queryClient.setQueryData(queryKeys.anilistData(), {
      user: null,
      lists: [],
      favourites: [],
      people: { staff: [], characters: [] },
    });
    setCurrentList("");
    setViewedFriend(null);
    const [, error] = await attempt(anilistApi.logout());

    if (error) reportBackgroundError("anilist.logout", error);
  }, [queryClient, setCurrentList, setViewedFriend]);

  const {
    selectedAnime,
    detailFromFilters,
    entryLookup,
    showDetail,
    openAnimeFromLookup,
    handleAnimeBack,
    handleRelated,
    handleDetailsClose,
  } = useAnilistDetail(base.lists);

  const source = useAnilistSource({
    entryLookup,
    favouriteIds: base.favouriteIds,
    favourites: base.favourites,
    friend: base.viewedFriend,
    friendData: base.viewedFriend
      ? {
          displayFavouriteIds: base.friendData.displayFavouriteIds,
          entryLookup: base.friendData.entryLookup,
          favourites: base.friendData.favourites,
          lists: base.friendData.lists,
          profile: base.friendData.profile,
        }
      : null,
    lists: base.lists,
    user: base.user,
  });

  const { handleRandomFromList } = useAnilistRandom(
    source.lists,
    base.currentList,
    entryLookup,
    showDetail,
  );
  const discovery = useRandomDiscovery();
  const { start: handleDiscoveryStart } = discovery;

  const handleFiltersClose = useCallback<() => void>(() => {
    discovery.close();
    handleDetailsClose();
    handleCloseModal("filters");
  }, [discovery, handleDetailsClose, handleCloseModal]);
  const toggleFavourite = useAnilistFavToggle();
  const { toggleStaff: toggleFavouriteStaff, toggleCharacter: toggleFavouriteChar } =
    useFavPeopleToggles();

  return {
    ...base,
    handleLogout,
    selectedAnime,
    detailFromFilters,
    entryLookup,
    showDetail,
    openAnimeFromLookup,
    handleAnimeBack,
    handleRelated,
    handleDetailsClose,
    source,
    handleRandomFromList,
    discovery,
    handleDiscoveryStart,
    handleFiltersClose,
    toggleFavourite,
    toggleFavouriteStaff,
    toggleFavouriteChar,
  };
}
