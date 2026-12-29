import { useCallback } from "react";

import { defaultAniListFilters } from "@/lib/anilist/anilist.filters.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { AniListFilters } from "@/types/anilist/anilist";
import type { AnilistActivityTab, AnilistModalName } from "@/types/ui/modals";

export function useAnilistRouteModals({
  handleOpenModal,
  handleCloseModal,
  handleOpenActivity,
  applyFilters,
}: {
  handleOpenModal: (name: AnilistModalName) => void;
  handleCloseModal: (name: AnilistModalName) => void;
  handleOpenActivity: (tab: AnilistActivityTab) => void;
  applyFilters: (filters: AniListFilters) => void;
}) {
  const handleFiltersOpen = useCallback<() => void>(
    () => handleOpenModal("filters"),
    [handleOpenModal],
  );
  const handleActivityFeed = useCallback<() => void>(
    () => handleOpenActivity("feed"),
    [handleOpenActivity],
  );
  const handleFavourites = useCallback<() => void>(
    () => handleOpenModal("favourites"),
    [handleOpenModal],
  );
  const handleStats = useCallback<() => void>(() => handleOpenModal("stats"), [handleOpenModal]);
  const handleBrowse = useCallback<() => void>(() => handleOpenModal("browse"), [handleOpenModal]);
  const handleRecs = useCallback<() => void>(() => handleOpenModal("recs"), [handleOpenModal]);
  const handlePrefetch = useCallback<() => void>(
    () => handleOpenModal("prefetch"),
    [handleOpenModal],
  );
  const handleSpotlight = useCallback<() => void>(
    () => handleOpenModal("spotlight"),
    [handleOpenModal],
  );
  const handleFriends = useCallback<() => void>(
    () => handleOpenModal("friends"),
    [handleOpenModal],
  );
  const handleLogin = useCallback<() => void>(() => handleOpenModal("auth"), [handleOpenModal]);
  const handleClose = useCallback<() => void>(
    () => handleCloseModal("spotlight"),
    [handleCloseModal],
  );
  const handleAuthClose = useCallback<() => void>(
    () => handleCloseModal("auth"),
    [handleCloseModal],
  );
  const handleRecsClose = useCallback<() => void>(
    () => handleCloseModal("recs"),
    [handleCloseModal],
  );
  const handleFriendsClose = useCallback<() => void>(
    () => handleCloseModal("friends"),
    [handleCloseModal],
  );
  const handleFavouritesClose = useCallback<() => void>(
    () => handleCloseModal("favourites"),
    [handleCloseModal],
  );
  const handleApplyFilters = useCallback<() => void>(
    () => applyFilters(defaultAniListFilters(settingsAtoms.anilistAdultContent.get())),
    [applyFilters],
  );
  const handleStatsClose = useCallback<() => void>(
    () => handleCloseModal("stats"),
    [handleCloseModal],
  );
  const handleBrowseClose = useCallback<() => void>(
    () => handleCloseModal("browse"),
    [handleCloseModal],
  );
  const handlePrefetchClose = useCallback<() => void>(
    () => handleCloseModal("prefetch"),
    [handleCloseModal],
  );

  return {
    handleFiltersOpen,
    handleActivityFeed,
    handleFavourites,
    handleStats,
    handleBrowse,
    handleRecs,
    handlePrefetch,
    handleSpotlight,
    handleFriends,
    handleLogin,
    handleClose,
    handleAuthClose,
    handleRecsClose,
    handleFriendsClose,
    handleFavouritesClose,
    handleApplyFilters,
    handleStatsClose,
    handleBrowseClose,
    handlePrefetchClose,
  };
}
