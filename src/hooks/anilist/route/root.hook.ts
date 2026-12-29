import { useEffect } from "react";

import { useAnilistActions } from "@/hooks/anilist/route/actions.hook";
import { useAnilistRouteBase } from "@/hooks/anilist/route/base.hook";
import { useAnilistRouteModals } from "@/hooks/anilist/route/modals.hook";
import { useAnilistRouteState } from "@/hooks/anilist/route/state.hook";
import { useAnilistRouteView } from "@/hooks/anilist/route/view.hook";
import { useSearchField } from "@/hooks/search/field.hook";
import { resolveFriendState } from "@/lib/anilist/anilist.route.utils";
import { searchAtoms, setAnilistSearchQuery, subscribeSearch } from "@/store/search.store";
import type { ActivityDetailBundle } from "@/types/anilist/anilist";

export function useAnilistRoute() {
  const base = useAnilistRouteBase();
  const state = useAnilistRouteState(base);
  const actions = useAnilistActions(state);
  const { setPage, setSearchTerms } = state;
  const field = useSearchField({
    query: state.searchTerms,
    setQuery: state.setSearchTerms,
    scope: "anilist",
    limit: 8,
    history: state.searchHistory,
    queryStats: state.queryStats,
    suggestionStats: state.suggestionStats,
    animeIndex: state.animeIndex,
    animeProfileId: state.animeProfileId,
    anilistBoost: state.suggestionBoost,
  });
  const view = useAnilistRouteView({
    source: state.source,
    user: state.user,
    sort: state.sort,
    deferredSearchTerms: field.deferredQuery,
    groupByStatus: state.groupByStatus,
    displayMode: state.displayMode,
    collapsedNames: state.collapsedNames,
    global: state.global,
    searchFilters: state.searchFilters,
    localFilter: state.localFilter,
    currentList: state.currentList,
    searchTerms: state.searchTerms,
    searchResults: state.searchResults,
    globalSort: state.globalSort,
    mangaMode: state.mangaMode,
    page: state.page,
    setPage: state.setPage,
    pageSize: state.pageSize,
  });

  useEffect(() => {
    setPage((p) => Math.min(p, view.lastPage));
  }, [setPage, view.lastPage]);

  useEffect(() => {
    const current = searchAtoms.anilistSearchQuery.get();

    if (current) {
      setSearchTerms(current);
      setAnilistSearchQuery(null);
    }

    let prev = searchAtoms.anilistSearchQuery.get();

    return subscribeSearch(() => {
      const cur = searchAtoms.anilistSearchQuery.get();

      if (cur && !prev) {
        setSearchTerms(cur);
        setAnilistSearchQuery(null);
      }

      prev = cur;
    });
  }, [setSearchTerms]);

  const friendState = resolveFriendState(
    state.viewedFriend,
    state.friendData.isLoading,
    state.friendData.isError,
  );
  const headerLoading =
    state.source.mode === "friend" ? friendState === "loading" : state.self.isListLoading;

  const detailBundle: ActivityDetailBundle = {
    entryLookup: state.entryLookup,
    scoreFormat: view.viewerScoreFormat,
    favouriteIds: state.favouriteIds,
    favouriteStaffIds: state.favouriteStaffIds,
    favouriteCharacterIds: state.favouriteCharacterIds,
    isLoggedIn: !!state.user,
    onFavouriteToggle: state.toggleFavourite,
    onStaffFavouriteToggle: state.toggleFavouriteStaff,
    onCharacterFavouriteToggle: state.toggleFavouriteChar,
    onTag: state.handleDetailTag,
    onGenre: state.handleGenre,
    onStudio: state.handleDetailStudio,
    onSeason: state.handleSeason,
    onSaved: actions.handleDetailsSaved,
  };
  const modals = useAnilistRouteModals({
    handleOpenModal: state.handleOpenModal,
    handleCloseModal: state.handleCloseModal,
    handleOpenActivity: state.handleOpenActivity,
    applyFilters: state.applyFilters,
  });

  return {
    ...state,
    ...actions,
    field,
    ...view,
    friendState,
    headerLoading,
    detailBundle,
    ...modals,
  };
}
