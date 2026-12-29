import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import { useAnilistIdentity } from "@/hooks/anilist/derived.hook";
import { useAnilistListState } from "@/hooks/anilist/route/list.hook";
import { useAnilistSearchState } from "@/hooks/anilist/route/search.hook";
import { useFriendAnilistData } from "@/hooks/anilist/friend.data.hook";
import { useAnilistModals } from "@/hooks/anilist/modals.hook";
import { useProfileRecs } from "@/hooks/anilist/search.hook";
import { useUserAnilistData } from "@/hooks/anilist/user.data.hook";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { ALL_LISTS_ID } from "@/lib/anilist/anilist.group.utils";
import { formatErrorDetail, showErrorOnce } from "@/lib/core/ui/notification.utils";
import { focusMainSearch } from "@/lib/ui/focus.hotkeys.utils";
import { anilistMangaMode } from "@/store/anilist.manga.store";
import { cacheAnilistProfile } from "@/store/anilist.store";
import { searchAtoms } from "@/store/search.store";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type { AniFriend, AniListSort } from "@/types/anilist/anilist";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCell } from "@hullperse/hp_utils/react";

export function useAnilistRouteBase() {
  const { t } = useI18n();
  const mangaMode = useCell(anilistMangaMode);
  useResolvedHotkeys<"focus-main">(
    [{ id: "focus-main", chord: "ctrl+KeyK", repeat: "once", keybindId: "focus.main" }],
    {
      onAction: () => focusMainSearch(),
    },
  );
  const queryClient = useQueryClient();
  const animeIndex = useCell(searchAtoms.animeIndex);
  const animeProfileId = useCell(searchAtoms.animeProfileId);
  const searchHistory = useCell(searchAtoms.history);
  const queryStats = useCell(searchAtoms.queryStats);
  const suggestionStats = useCell(searchAtoms.suggestionStats);

  const [currentList, setCurrentList] = useState<string>("");
  useEffect(() => setCurrentList(ALL_LISTS_ID), [mangaMode]);
  const { views, handleOpenModal, handleCloseModal, handleOpenActivity, handleCloseActivity } =
    useAnilistModals();
  const [viewedFriend, setViewedFriend] = useState<AniFriend | null>(null);

  const self = useUserAnilistData({ manga: mangaMode });
  const friendData = useFriendAnilistData(viewedFriend, mangaMode);

  const user = self.user;
  const lists = self.lists;
  const favourites = self.favourites;
  const { recs, recsLoading } = useProfileRecs(user, views.recs);

  useEffect(() => {
    if (!user || mangaMode) return;
    anilistApi.syncFranchiseToIndex().catch((error: unknown) => {
      reportBackgroundError("franchise.sync", error);

      if (settingsAtoms.notifyScanErrors.get()) {
        showErrorOnce("franchise-sync", t("notification.sync.failed"), formatErrorDetail(error));
      }
    });
  }, [mangaMode, t, user]);

  const {
    people,
    friends,
    favouriteIds,
    favouriteStaffIds,
    favouriteCharacterIds,
    friendIds,
    allAnimeIds,
    listIds,
    hasFavourites,
  } = useAnilistIdentity({ data: self.data, lists, favourites });

  useEffect(() => {
    if (friendData.profile) cacheAnilistProfile(friendData.profile);
  }, [friendData.profile]);

  const sort = useCell(settingsAtoms.anilistListSort);
  const handleSort = useCallback<(next: AniListSort) => void>((next: AniListSort) => {
    patchSettings({ anilistListSort: next });
  }, []);
  const groupByStatus = useCell(settingsAtoms.anilistGroupByStatus);
  const displayMode = useCell(settingsAtoms.anilistDisplayMode);
  const collapsedNames = useCell(settingsAtoms.anilistCollapsedLists);
  const handleGroupByStatus = useCallback<(grouped: boolean) => void>((grouped: boolean) => {
    patchSettings({ anilistGroupByStatus: grouped });
  }, []);
  const handleDisplayMode = useCallback<(mode: "scroll" | "pagination") => void>(
    (mode: "scroll" | "pagination") => {
      patchSettings({ anilistDisplayMode: mode });
    },
    [],
  );
  const listState = useAnilistListState({ lists, setCurrentList });
  const searchState = useAnilistSearchState({ setCurrentList });
  const { clearLocalFilter, handleReset } = searchState;

  const handleResetMode = useCallback<() => void>(() => {
    clearLocalFilter();
    handleReset();
  }, [clearLocalFilter, handleReset]);

  return {
    t,
    mangaMode,
    queryClient,
    animeIndex,
    animeProfileId,
    searchHistory,
    queryStats,
    suggestionStats,
    currentList,
    setCurrentList,
    views,
    handleOpenModal,
    handleCloseModal,
    handleOpenActivity,
    handleCloseActivity,
    viewedFriend,
    setViewedFriend,
    self,
    friendData,
    user,
    lists,
    favourites,
    recs,
    recsLoading,
    people,
    friends,
    favouriteIds,
    favouriteStaffIds,
    favouriteCharacterIds,
    friendIds,
    allAnimeIds,
    listIds,
    hasFavourites,
    sort,
    handleSort,
    groupByStatus,
    displayMode,
    collapsedNames,
    handleGroupByStatus,
    handleDisplayMode,
    ...listState,
    ...searchState,
    handleResetMode,
  };
}
