import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import {
  useAnilistEntries,
  useAnilistIdentity,
  useAnilistSource,
} from "@/hooks/anilist/derived.hook";
import { useAnilistDetail } from "@/hooks/anilist/detail.hook";
import { useRandomDiscovery } from "@/hooks/anilist/discovery.hook";
import { useAnilistListView } from "@/hooks/anilist/list.view.hook";
import { useAnilistLocalFilter } from "@/hooks/anilist/local.filter.hook";
import { useAnilistModals } from "@/hooks/anilist/modals.hook";
import { useFavPeopleToggles } from "@/hooks/anilist/people.hook";
import { useAnilistRandom } from "@/hooks/anilist/random.hook";
import { useAnilistSearch, useProfileRecs } from "@/hooks/anilist/search.hook";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { usePagination } from "@/hooks/pagination.hook";
import { useSearchField } from "@/hooks/search/field.hook";
import { useAnilistAuth } from "@/hooks/anilist/auth.hook";
import { useAnilistFavToggle } from "@/hooks/anilist/favourite.hook";
import { defaultAniListFilters } from "@/lib/anilist/anilist.filters.utils";
import { ALL_LISTS_ID } from "@/lib/anilist/anilist.group.utils";
import {
  buildAnilistSourceKey,
  resolveAniListView,
  resolveFriendState,
} from "@/lib/anilist/anilist.route.utils";
import { parseScoreFormat, resolveScoreFormat } from "@/lib/anilist/anilist.score.utils";
import { focusMainSearch } from "@/lib/ui/focus.hotkeys.utils";
import { ignoreTabCycle, stepTabId } from "@/lib/ui/tabs.hotkeys.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { showErrorOnce, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { paginate } from "@/lib/core/text/pagination.utils";
import { addAnilistFriend, cacheAnilistProfile, removeAnilistFriend } from "@/store/anilist.store";
import { anilistMangaMode } from "@/store/anilist.manga.store";
import { AniListMediaMode } from "@/routes/components/anilist/media.mode.anilist";
import { searchAtoms, setAnilistSearchQuery, subscribeSearch } from "@/store/search.store";
import { patchSettings, settingsAtoms, syncCoverMode } from "@/store/settings.store";
import type {
  ActivityDetailBundle,
  AniFriend,
  AniFriendMinimal,
  AniListAnime,
  AniListSort,
  AniUserProfile,
  GlobalSort,
} from "@/types/anilist/anilist";

import AniListDetModalHost from "@/routes/components/anilist/detail/host.detail";
import GlobalSearchFooter from "@/routes/components/anilist/global.search.footer.anilist";
import { useFriendAnilistData } from "@/hooks/anilist/friend.data.hook";
import AniListGlobalSortBar from "@/routes/components/anilist/global.sort.bar.anilist";

import AniListProfSecs from "@/routes/components/anilist/profile.sections.anilist";
import AniListResultsHost from "@/routes/components/anilist/results.host.anilist";
import AniListSearchToolbar from "@/routes/components/anilist/search.toolbar.anilist";
import AniListExtraModals from "@/routes/components/anilist/secondary.modals.anilist";
import SpotlightModal from "@/routes/components/anilist/spotlight/modal.spotlight";
import AniListStateViews from "@/routes/components/anilist/state.views.anilist";
import { useUserAnilistData } from "@/hooks/anilist/user.data.hook";

function AnilistRoute() {
  const {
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
    hasFavourites,
    sort,
    handleSort,
    groupByStatus,
    displayMode,
    collapsedNames,
    handleGroupByStatus,
    handleDisplayMode,
    handleListCollapse,
    globalSort,
    setGlobalSort,
    page,
    setPage,
    pageSize,
    suggestionBoost,
    scrollRef,
    applyFilters,
    fetchNextSearchPage,
    global,
    handleClearSearch,
    handleGenre,
    handleReset,
    handleSeason,
    hasNextSearchPage,
    loadingSearch,
    loadingSearchMore,
    searchFilters,
    searchMode,
    searchResults,
    searchTag,
    searchTerms,
    setSearchTerms,
    localFilter,
    handleDetailTag,
    handleDetailStudio,
    clearLocalFilter,
    searchLocalGlobally,
    handleSelectList,
    handleGlobalMode,
    handleResetMode,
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
  } = useLogicPart6();

  const {
    handleDetailsSaved,
    handleAuthSuccess,
    handleAddFriend,
    handleAddManyFriends,
    handleOpenFriend,
    handleBackToSelf,
    handleSelectAnime,
    field,
    displayScoreFormat,
    viewerScoreFormat,
    grouped,
    collapsedLists,
    useScrollView,
    effectiveDisplayMode,
    activeEntries,
    filteredEntries,
    displayEntries,
    isLocal,
    localSearchActive,
    pageForKey,
    total,
    from,
    to,
    lastPage,
    pagedEntries,
  } = useLogicPart3({
    queryClient,
    handleCloseModal,
    setViewedFriend,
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
    searchTerms,
    searchHistory,
    queryStats,
    suggestionStats,
    animeIndex,
    animeProfileId,
    suggestionBoost,
    user,
    sort,
    groupByStatus,
    displayMode,
    collapsedNames,
    searchFilters,
    localFilter,
    currentList,
    searchResults,
    globalSort,
    mangaMode,
    page,
    pageSize,
  });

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

  const friendState = resolveFriendState(viewedFriend, friendData.isLoading, friendData.isError);
  const headerLoading = source.mode === "friend" ? friendState === "loading" : self.isListLoading;

  const detailBundle: ActivityDetailBundle = {
    entryLookup,
    scoreFormat: viewerScoreFormat,
    favouriteIds,
    favouriteStaffIds,
    favouriteCharacterIds,
    isLoggedIn: !!user,
    onFavouriteToggle: toggleFavourite,
    onStaffFavouriteToggle: toggleFavouriteStaff,
    onCharacterFavouriteToggle: toggleFavouriteChar,
    onTag: handleDetailTag,
    onGenre: handleGenre,
    onStudio: handleDetailStudio,
    onSeason: handleSeason,
    onSaved: handleDetailsSaved,
  };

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
  const {
    handleRecsClose,
    handleFriendsClose,
    handleFavouritesClose,
    handleApplyFilters,
    handleStatsClose,
    handleBrowseClose,
    handlePrefetchClose,
  } = useLogicPart4({ handleCloseModal, applyFilters });

  return (
    <div className="flex h-full w-full flex-col gap-1">
      <renderParts.part1
        self={self}
        user={user}
        source={source}
        field={field}
        global={global}
        handleGlobalMode={handleGlobalMode}
        handleResetMode={handleResetMode}
        handleClearSearch={handleClearSearch}
        searchFilters={searchFilters}
        handleFiltersOpen={handleFiltersOpen}
        loadingSearch={loadingSearch}
        headerLoading={headerLoading}
        isLocal={isLocal}
        currentList={currentList}
        handleSelectList={handleSelectList}
        searchTerms={searchTerms}
        sort={sort}
        handleSort={handleSort}
        hasFavourites={hasFavourites}
        grouped={grouped}
        groupByStatus={groupByStatus}
        handleGroupByStatus={handleGroupByStatus}
        effectiveDisplayMode={effectiveDisplayMode}
        handleDisplayMode={handleDisplayMode}
        handleActivityFeed={handleActivityFeed}
        handleFavourites={handleFavourites}
        handleRandomFromList={handleRandomFromList}
        handleStats={handleStats}
        handleBrowse={handleBrowse}
        handleRecs={handleRecs}
        handlePrefetch={handlePrefetch}
        handleSpotlight={handleSpotlight}
        handleFriends={handleFriends}
        handleLogout={handleLogout}
        handleBackToSelf={handleBackToSelf}
        localFilter={localFilter}
        filteredEntries={filteredEntries}
        clearLocalFilter={clearLocalFilter}
        searchLocalGlobally={searchLocalGlobally}
        searchResults={searchResults}
        globalSort={globalSort}
        setGlobalSort={setGlobalSort}
        friendState={friendState}
        localSearchActive={localSearchActive}
        handleLogin={handleLogin}
      />

      <renderParts.part2
        useScrollView={useScrollView}
        displayEntries={displayEntries}
        pagedEntries={pagedEntries}
        source={source}
        displayScoreFormat={displayScoreFormat}
        handleSelectAnime={handleSelectAnime}
        scrollRef={scrollRef}
        user={user}
        global={global}
        localSearchActive={localSearchActive}
        searchResults={searchResults}
        searchTag={searchTag}
        searchMode={searchMode}
        currentList={currentList}
        filteredEntries={filteredEntries}
        activeEntries={activeEntries}
        total={total}
        pageForKey={pageForKey}
        lastPage={lastPage}
        from={from}
        to={to}
        setPage={setPage}
        grouped={grouped}
        collapsedLists={collapsedLists}
        handleListCollapse={handleListCollapse}
        hasNextSearchPage={hasNextSearchPage}
        loadingSearchMore={loadingSearchMore}
        fetchNextSearchPage={fetchNextSearchPage}
        t={t}
        selectedAnime={selectedAnime}
        entryLookup={entryLookup}
        viewerScoreFormat={viewerScoreFormat}
        favouriteIds={favouriteIds}
        favouriteStaffIds={favouriteStaffIds}
        favouriteCharacterIds={favouriteCharacterIds}
        toggleFavourite={toggleFavourite}
        toggleFavouriteStaff={toggleFavouriteStaff}
        toggleFavouriteChar={toggleFavouriteChar}
        handleDetailTag={handleDetailTag}
        handleGenre={handleGenre}
        handleDetailStudio={handleDetailStudio}
        handleSeason={handleSeason}
        handleRelated={handleRelated}
        handleAnimeBack={handleAnimeBack}
        handleDetailsClose={handleDetailsClose}
        handleDetailsSaved={handleDetailsSaved}
        views={views}
        detailBundle={detailBundle}
        handleClose={handleClose}
      />

      <renderParts.part3
        source={source}
        entryLookup={entryLookup}
        views={views}
        recsLoading={recsLoading}
        user={user}
        handleAuthSuccess={handleAuthSuccess}
        handleAuthClose={handleAuthClose}
        recs={recs}
        handleRecsClose={handleRecsClose}
        openAnimeFromLookup={openAnimeFromLookup}
        friendIds={friendIds}
        lists={lists}
        viewerScoreFormat={viewerScoreFormat}
        handleCloseActivity={handleCloseActivity}
        detailBundle={detailBundle}
        friends={friends}
        handleAddFriend={handleAddFriend}
        handleAddManyFriends={handleAddManyFriends}
        handleOpenFriend={handleOpenFriend}
        handleFriendsClose={handleFriendsClose}
        favourites={favourites}
        handleFavouritesClose={handleFavouritesClose}
        people={people}
        favouriteStaffIds={favouriteStaffIds}
        favouriteCharacterIds={favouriteCharacterIds}
        toggleFavouriteStaff={toggleFavouriteStaff}
        toggleFavouriteChar={toggleFavouriteChar}
        searchFilters={searchFilters}
        global={global}
        applyFilters={applyFilters}
        handleApplyFilters={handleApplyFilters}
        handleFiltersClose={handleFiltersClose}
        handleDiscoveryStart={handleDiscoveryStart}
        discovery={discovery}
        handleStatsClose={handleStatsClose}
        handleBrowseClose={handleBrowseClose}
        allAnimeIds={allAnimeIds}
        handlePrefetchClose={handlePrefetchClose}
      />
    </div>
  );
}

export default AnilistRoute;

const renderParts = { part1: renderPart1, part2: renderPart2, part3: renderPart3 };

function renderPart1({
  self,
  user,
  source,
  field,
  global,
  handleGlobalMode,
  handleResetMode,
  handleClearSearch,
  searchFilters,
  handleFiltersOpen,
  loadingSearch,
  headerLoading,
  isLocal,
  currentList,
  handleSelectList,
  searchTerms,
  sort,
  handleSort,
  hasFavourites,
  grouped,
  groupByStatus,
  handleGroupByStatus,
  effectiveDisplayMode,
  handleDisplayMode,
  handleActivityFeed,
  handleFavourites,
  handleRandomFromList,
  handleStats,
  handleBrowse,
  handleRecs,
  handlePrefetch,
  handleSpotlight,
  handleFriends,
  handleLogout,
  handleBackToSelf,
  localFilter,
  filteredEntries,
  clearLocalFilter,
  searchLocalGlobally,
  searchResults,
  globalSort,
  setGlobalSort,
  friendState,
  localSearchActive,
  handleLogin,
}: {
  self: {
    data: import("@/types/anilist/anilist").AnilistRouteData | undefined;
    isLoading: boolean;
    isListLoading: boolean;
    lists: import("@/types/anilist/anilist").AniListCollection[];
    favourites: import("@/types/anilist/anilist").FavouriteAnime[];
    user: import("@/types/anilist/anilist").AniUser | null;
  };
  user: import("@/types/anilist/anilist").AniUser | null;
  source: import("@/types/anilist/anilist").AniListSource;
  field: import("@/types/search/search").SearchField;
  global: boolean;
  handleGlobalMode: () => void;
  handleResetMode: () => void;
  handleClearSearch: () => void;
  searchFilters: import("@/types/anilist/anilist").AniListFilters;
  handleFiltersOpen: () => void;
  loadingSearch: boolean;
  headerLoading: boolean;
  isLocal: boolean;
  currentList: string;
  handleSelectList: (name: string) => void;
  searchTerms: string;
  sort: import("@/types/anilist/anilist").AniListSort;
  handleSort: (next: import("@/types/anilist/anilist").AniListSort) => void;
  hasFavourites: boolean;
  grouped: import("@/types/anilist/anilist").AniListGroup[] | null;
  groupByStatus: boolean;
  handleGroupByStatus: (grouped: boolean) => void;
  effectiveDisplayMode: "pagination" | "scroll";
  handleDisplayMode: (mode: "pagination" | "scroll") => void;
  handleActivityFeed: () => void;
  handleFavourites: () => void;
  handleRandomFromList: () => void;
  handleStats: () => void;
  handleBrowse: () => void;
  handleRecs: () => void;
  handlePrefetch: () => void;
  handleSpotlight: () => void;
  handleFriends: () => void;
  handleLogout: () => Promise<void>;
  handleBackToSelf: () => void;
  localFilter: import("@/types/anilist/entries").LocalMediaFilter | null;
  filteredEntries: import("@/types/anilist/anilist").AniListEntry[];
  clearLocalFilter: () => void;
  searchLocalGlobally: () => void;
  searchResults: import("@/types/anilist/anilist").AniMedia[];
  globalSort: import("@/types/anilist/anilist").GlobalSort;
  setGlobalSort: React.Dispatch<React.SetStateAction<import("@/types/anilist/anilist").GlobalSort>>;
  friendState: "error" | "loading" | null;
  localSearchActive: boolean;
  handleLogin: () => void;
}) {
  return (
    <>
      {!self.isLoading &&
        (user && source.caps.search ? (
          <AniListSearchToolbar
            field={field}
            global={global}
            onGlobal={handleGlobalMode}
            onReset={handleResetMode}
            onClearSearch={handleClearSearch}
            filters={searchFilters}
            onFiltersOpen={handleFiltersOpen}
            loadingSearch={loadingSearch}
          />
        ) : (
          <div className="ui-toolbar ui-panel">
            <AniListMediaMode />
          </div>
        ))}

      <AniListProfSecs
        source={source}
        isLoading={headerLoading}
        isLocal={isLocal}
        global={global}
        currentList={currentList}
        onSelectList={handleSelectList}
        searchTerms={searchTerms}
        sort={sort}
        onSortChange={handleSort}
        hasFavourites={hasFavourites}
        grouped={grouped !== null}
        groupByStatus={groupByStatus}
        onGroupChange={handleGroupByStatus}
        displayMode={effectiveDisplayMode}
        onDisplayChange={handleDisplayMode}
        onActivityFeed={handleActivityFeed}
        onFavourites={handleFavourites}
        onRandom={handleRandomFromList}
        onStats={handleStats}
        onBrowse={handleBrowse}
        onRecs={handleRecs}
        onPrefetch={handlePrefetch}
        onSpotlight={handleSpotlight}
        onFriends={handleFriends}
        onLogout={handleLogout}
        onBackToSelf={handleBackToSelf}
        filters={searchFilters}
        localFilter={localFilter}
        localFilterCount={filteredEntries.length}
        onClearLocalFilter={clearLocalFilter}
        onSearchLocalFilterGlobally={searchLocalGlobally}
      />

      {global && searchResults.length > 0 && (
        <AniListGlobalSortBar sort={globalSort} onSortChange={setGlobalSort} />
      )}

      <AniListStateViews
        view={resolveAniListView({
          friendState,
          isLoading: self.isLoading,
          hasLists: source.lists.length > 0,
          global,
          isLocal: localSearchActive,
          hasUser: !!user,
          loadingSearch,
          hasSearchResults: searchResults.length > 0,
        })}
        onLogin={handleLogin}
      />
    </>
  );
}

function renderPart2({
  useScrollView,
  displayEntries,
  pagedEntries,
  source,
  displayScoreFormat,
  handleSelectAnime,
  scrollRef,
  user,
  global,
  localSearchActive,
  searchResults,
  searchTag,
  searchMode,
  currentList,
  filteredEntries,
  activeEntries,
  total,
  pageForKey,
  lastPage,
  from,
  to,
  setPage,
  grouped,
  collapsedLists,
  handleListCollapse,
  hasNextSearchPage,
  loadingSearchMore,
  fetchNextSearchPage,
  t,
  selectedAnime,
  entryLookup,
  viewerScoreFormat,
  favouriteIds,
  favouriteStaffIds,
  favouriteCharacterIds,
  toggleFavourite,
  toggleFavouriteStaff,
  toggleFavouriteChar,
  handleDetailTag,
  handleGenre,
  handleDetailStudio,
  handleSeason,
  handleRelated,
  handleAnimeBack,
  handleDetailsClose,
  handleDetailsSaved,
  views,
  detailBundle,
  handleClose,
}: {
  useScrollView: boolean;
  displayEntries: import("@/types/anilist/anilist").AniMedia[];
  pagedEntries: import("@/types/anilist/anilist").AniMedia[];
  source: import("@/types/anilist/anilist").AniListSource;
  displayScoreFormat: import("@/types/anilist/anilist.score").AnilistScoreFormat;
  handleSelectAnime: (anime: import("@/types/anilist/anilist").AniListAnime) => void;
  scrollRef: React.RefObject<HTMLElement | null>;
  user: import("@/types/anilist/anilist").AniUser | null;
  global: boolean;
  localSearchActive: boolean;
  searchResults: import("@/types/anilist/anilist").AniMedia[];
  searchTag: string | null;
  searchMode: import("@/types/anilist/anilist").SearchMode;
  currentList: string;
  filteredEntries: import("@/types/anilist/anilist").AniListEntry[];
  activeEntries: import("@/types/anilist/anilist").AniListEntry[];
  total: number;
  pageForKey: number;
  lastPage: number;
  from: number;
  to: number;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  grouped: import("@/types/anilist/anilist").AniListGroup[] | null;
  collapsedLists: Set<string>;
  handleListCollapse: (name: string) => void;
  hasNextSearchPage: boolean;
  loadingSearchMore: boolean;
  fetchNextSearchPage: () => void;
  t: ReturnType<typeof useI18n>["t"];
  selectedAnime: import("@/types/anilist/anilist").AniListAnime;
  entryLookup: import("@/types/anilist/entries").EntryLookup;
  viewerScoreFormat: import("@/types/anilist/anilist.score").AnilistScoreFormat;
  favouriteIds: Set<number>;
  favouriteStaffIds: Set<number>;
  favouriteCharacterIds: Set<number>;
  toggleFavourite: (animeId: number) => Promise<void>;
  toggleFavouriteStaff: (staffId: number) => Promise<void>;
  toggleFavouriteChar: (characterId: number) => Promise<void>;
  handleDetailTag: (value: string) => void;
  handleGenre: (genre: string) => void;
  handleDetailStudio: (id: number, name: string) => void;
  handleSeason: (season: string, seasonYear: number | null) => void;
  handleRelated: (id: number) => void;
  handleAnimeBack: (() => void) | undefined;
  handleDetailsClose: () => void;
  handleDetailsSaved: () => void;
  views: import("@/types/ui/modals").AnilistModalViews;
  detailBundle: import("@/types/anilist/anilist").ActivityDetailBundle;
  handleClose: () => void;
}) {
  return (
    <>
      <AniListResultsHost
        scroll={useScrollView}
        items={displayEntries}
        pagedEntries={pagedEntries}
        entryLookup={source.displayLookup}
        favouriteIds={source.displayFavouriteIds}
        scoreFormat={displayScoreFormat}
        onSelect={handleSelectAnime}
        scrollRef={scrollRef}
        showPagination={(!!user || global) && displayEntries.length > 0}
        pagination={{
          global,
          isLocal: localSearchActive,
          hasUser: !!user,
          searchResultsCount: searchResults.length,
          searchTag,
          searchMode,
          currentList,
          filteredCount: filteredEntries.length,
          activeCount: activeEntries.length,
          total,
          page: pageForKey,
          lastPage,
          from,
          to,
          onPageChange: setPage,
          scrollRef,
        }}
        groups={grouped}
        collapsedLists={collapsedLists}
        onToggleListCollapsed={handleListCollapse}
      />

      <GlobalSearchFooter
        global={global}
        hasNext={hasNextSearchPage}
        count={searchResults.length}
        loading={loadingSearchMore}
        onLoad={fetchNextSearchPage}
        label={t("anilist.route.load.more")}
      />

      <AniListDetModalHost
        selectedAnime={selectedAnime}
        entryLookup={entryLookup}
        scoreFormat={viewerScoreFormat}
        favouriteIds={favouriteIds}
        favouriteStaffIds={favouriteStaffIds}
        favouriteCharacterIds={favouriteCharacterIds}
        isLoggedIn={!!user}
        onFavouriteToggle={toggleFavourite}
        onStaffFavouriteToggle={toggleFavouriteStaff}
        onCharacterFavouriteToggle={toggleFavouriteChar}
        onTag={handleDetailTag}
        onGenre={handleGenre}
        onStudio={handleDetailStudio}
        onSeason={handleSeason}
        onRelated={handleRelated}
        onBack={handleAnimeBack}
        onClose={handleDetailsClose}
        onSaved={handleDetailsSaved}
      />

      {views.spotlight && source.caps.modals && (
        <SpotlightModal hasUser={!!user} detail={detailBundle} onClose={handleClose} />
      )}
    </>
  );
}

function renderPart3({
  source,
  entryLookup,
  views,
  recsLoading,
  user,
  handleAuthSuccess,
  handleAuthClose,
  recs,
  handleRecsClose,
  openAnimeFromLookup,
  friendIds,
  lists,
  viewerScoreFormat,
  handleCloseActivity,
  detailBundle,
  friends,
  handleAddFriend,
  handleAddManyFriends,
  handleOpenFriend,
  handleFriendsClose,
  favourites,
  handleFavouritesClose,
  people,
  favouriteStaffIds,
  favouriteCharacterIds,
  toggleFavouriteStaff,
  toggleFavouriteChar,
  searchFilters,
  global,
  applyFilters,
  handleApplyFilters,
  handleFiltersClose,
  handleDiscoveryStart,
  discovery,
  handleStatsClose,
  handleBrowseClose,
  allAnimeIds,
  handlePrefetchClose,
}: {
  source: import("@/types/anilist/anilist").AniListSource;
  entryLookup: import("@/types/anilist/entries").EntryLookup;
  views: import("@/types/ui/modals").AnilistModalViews;
  recsLoading: boolean;
  user: import("@/types/anilist/anilist").AniUser | null;
  handleAuthSuccess: (authUser: import("@/types/anilist/anilist").AniUser) => void;
  handleAuthClose: () => void;
  recs: import("@/types/anilist/anilist").AniRecommendation[];
  handleRecsClose: () => void;
  openAnimeFromLookup: (id: number) => void;
  friendIds: number[];
  lists: import("@/types/anilist/anilist").AniListCollection[];
  viewerScoreFormat: import("@/types/anilist/anilist.score").AnilistScoreFormat;
  handleCloseActivity: () => void;
  detailBundle: import("@/types/anilist/anilist").ActivityDetailBundle;
  friends: import("@/types/anilist/anilist").AniFriend[];
  handleAddFriend: (profile: import("@/types/anilist/anilist").AniUserProfile) => void;
  handleAddManyFriends: (minimal: import("@/types/anilist/anilist").AniFriendMinimal[]) => void;
  handleOpenFriend: (friend: import("@/types/anilist/anilist").AniFriend) => void;
  handleFriendsClose: () => void;
  favourites: import("@/types/anilist/anilist").FavouriteAnime[];
  handleFavouritesClose: () => void;
  people: import("@/types/anilist/anilist").FavouritePeople;
  favouriteStaffIds: Set<number>;
  favouriteCharacterIds: Set<number>;
  toggleFavouriteStaff: (staffId: number) => Promise<void>;
  toggleFavouriteChar: (characterId: number) => Promise<void>;
  searchFilters: import("@/types/anilist/anilist").AniListFilters;
  global: boolean;
  applyFilters: (filters: import("@/types/anilist/anilist").AniListFilters) => void;
  handleApplyFilters: () => void;
  handleFiltersClose: () => void;
  handleDiscoveryStart: (filters: import("@/types/anilist/anilist").AniListFilters) => void;
  discovery: import("@/types/core/discovery").RandomDiscovery;
  handleStatsClose: () => void;
  handleBrowseClose: () => void;
  allAnimeIds: number[];
  handlePrefetchClose: () => void;
}) {
  return (
    source.caps.modals && (
      <AniListExtraModals
        entryLookup={entryLookup}
        views={{
          auth: views.auth,
          recs: views.recs,
          recsLoading,
          activity: views.activity.open && !!user,
          friends: views.friends && !!user,
          favourites: views.favourites,
          filters: views.filters,
          stats: views.stats,
          browse: views.browse,
          prefetch: views.prefetch,
        }}
        onAuthSuccess={handleAuthSuccess}
        onAuthClose={handleAuthClose}
        recs={recs}
        onRecsClose={handleRecsClose}
        onRecsAnime={openAnimeFromLookup}
        userId={user?.id ?? null}
        friendIds={friendIds}
        lists={lists}
        selfUser={user}
        scoreFormat={viewerScoreFormat}
        activityTab={views.activity.tab}
        onActivityClose={handleCloseActivity}
        activityDetail={detailBundle}
        friends={friends}
        onAddFriend={handleAddFriend}
        onAddManyFriends={handleAddManyFriends}
        onRemoveFriend={removeAnilistFriend}
        onViewFriendLists={handleOpenFriend}
        onFriendsClose={handleFriendsClose}
        favourites={favourites}
        onFavouritesClose={handleFavouritesClose}
        onFavouritesAnime={openAnimeFromLookup}
        people={people}
        isLoggedIn={!!user}
        favouriteStaffIds={favouriteStaffIds}
        favouriteCharacterIds={favouriteCharacterIds}
        onStaffFavouriteToggle={toggleFavouriteStaff}
        onCharacterFavouriteToggle={toggleFavouriteChar}
        filters={searchFilters}
        isLocalFilters={!global}
        onFiltersApply={applyFilters}
        onFiltersReset={handleApplyFilters}
        onFiltersClose={handleFiltersClose}
        onFiltersRandom={handleDiscoveryStart}
        randomPending={discovery.pending}
        discovery={discovery}
        detail={detailBundle}
        onStatsClose={handleStatsClose}
        onBrowseClose={handleBrowseClose}
        animeIds={allAnimeIds}
        onPrefetchClose={handlePrefetchClose}
      />
    )
  );
}

function useLogicPart1({
  lists,
  setCurrentList,
}: {
  lists: import("@/types/anilist/anilist").AniListCollection[];
  setCurrentList: React.Dispatch<React.SetStateAction<string>>;
}) {
  const handleListCollapse = useCallback<(name: string) => void>((name: string) => {
    const current = settingsAtoms.anilistCollapsedLists.get();
    const next = current.includes(name)
      ? current.filter((item) => item !== name)
      : [...current, name];
    patchSettings({ anilistCollapsedLists: next });
  }, []);
  const [globalSort, setGlobalSort] = useState<GlobalSort>({
    key: "relevance",
    dir: "desc",
  });
  const [page, setPage] = useState<number>(1);
  const pageSize = useCell(settingsAtoms.anilistPageSize);
  const suggestionBoost = useCell(settingsAtoms.anilistSuggestionBoost);
  const scrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (lists.length === 0) return;
    setCurrentList((prev) => {
      if (prev) return prev;
      const first = lists.find((c) => c.entries.length > 0);

      return first?.name ?? "";
    });
  }, [lists, setCurrentList]);
  const {
    applyFilters,
    fetchNextSearchPage,
    global,
    handleClearSearch,
    handleGenre,
    handleGlobal,
    handleReset,
    handleSeason,
    handleStudio,
    handleTag,
    hasNextSearchPage,
    loadingSearch,
    loadingSearchMore,
    searchFilters,
    searchMode,
    searchResults,
    searchTag,
    searchTerms,
    setSearchTerms,
  } = useAnilistSearch();

  const {
    filter: localFilter,
    selectTag: handleDetailTag,
    selectStudio: handleDetailStudio,
    clear: clearLocalFilter,
    searchGlobally: searchLocalGlobally,
  } = useAnilistLocalFilter({
    global,
    onTag: handleTag,
    onStudio: handleStudio,
  });

  const handleSelectList = useCallback<(name: string) => void>(
    (name: string) => {
      setCurrentList(name);
      clearLocalFilter();

      if (global) handleReset();
    },
    [global, handleReset, clearLocalFilter, setCurrentList],
  );

  const handleGlobalMode = useCallback<() => void>(() => {
    clearLocalFilter();
    handleGlobal();
  }, [handleGlobal, clearLocalFilter]);

  return {
    handleListCollapse,
    globalSort,
    setGlobalSort,
    page,
    setPage,
    pageSize,
    suggestionBoost,
    scrollRef,
    applyFilters,
    fetchNextSearchPage,
    global,
    handleClearSearch,
    handleGenre,
    handleReset,
    handleSeason,
    hasNextSearchPage,
    loadingSearch,
    loadingSearchMore,
    searchFilters,
    searchMode,
    searchResults,
    searchTag,
    searchTerms,
    setSearchTerms,
    localFilter,
    handleDetailTag,
    handleDetailStudio,
    clearLocalFilter,
    searchLocalGlobally,
    handleSelectList,
    handleGlobalMode,
  };
}

function useLogicPart2({
  source,
  user,
  sort,
  deferredSearchTerms,
  groupByStatus,
  displayMode,
  collapsedNames,
  global,
  searchFilters,
  localFilter,
  currentList,
  searchTerms,
  searchResults,
  globalSort,
  mangaMode,
  page,
  setPage,
  pageSize,
}: {
  source: import("@/types/anilist/anilist").AniListSource;
  user: import("@/types/anilist/anilist").AniUser | null;
  sort: import("@/types/anilist/anilist").AniListSort;
  deferredSearchTerms: string;
  groupByStatus: boolean;
  displayMode: "pagination" | "scroll";
  collapsedNames: string[];
  global: boolean;
  searchFilters: import("@/types/anilist/anilist").AniListFilters;
  localFilter: import("@/types/anilist/entries").LocalMediaFilter | null;
  currentList: string;
  searchTerms: string;
  searchResults: import("@/types/anilist/anilist").AniMedia[];
  globalSort: import("@/types/anilist/anilist").GlobalSort;
  mangaMode: boolean;
  page: number;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  pageSize: number;
}) {
  const displayScoreFormat = useMemo<import("@/types/anilist/anilist.score").AnilistScoreFormat>(
    () =>
      resolveScoreFormat(
        source.mode,
        source.friendProfile?.score_format,
        source.user?.score_format,
      ),
    [source.friendProfile, source.mode, source.user],
  );
  const viewerScoreFormat = useMemo<import("@/types/anilist/anilist.score").AnilistScoreFormat>(
    () => parseScoreFormat(user?.score_format),
    [user],
  );
  const { grouped, collapsedLists, useScrollView, effectiveDisplayMode } = useAnilistListView({
    lists: source.lists,
    sort,
    searchTerms: deferredSearchTerms,
    groupByStatus,
    displayMode,
    collapsedNames,
    user,
    global,
    filters: searchFilters,
    mediaFilter: localFilter,
  });
  const { activeEntries, filteredEntries, displayEntries, isLocal, localSearchActive } =
    useAnilistEntries({
      lists: source.lists,
      currentList,
      sort,
      searchTerms,
      filterTerms: deferredSearchTerms,
      global,
      filters: searchFilters,
      localFilter,
      searchResults,
      globalSort,
      grouped: grouped !== null,
    });
  const localFilterSignature = useMemo<string>(() => JSON.stringify(localFilter), [localFilter]);
  const sourceKey = useMemo<string>(
    () =>
      `${mangaMode}|${buildAnilistSourceKey({
        currentList,
        sort,
        searchTerms: deferredSearchTerms,
        global,
        filters: searchFilters,
      })}|${localFilterSignature}`,
    [
      mangaMode,
      currentList,
      sort,
      deferredSearchTerms,
      global,
      searchFilters,
      localFilterSignature,
    ],
  );
  const [pageSourceKey, setPageSourceKey] = useState<string>(sourceKey);
  const pageForKey = pageSourceKey === sourceKey ? page : 1;
  useEffect(() => {
    if (pageSourceKey === sourceKey) return;
    setPageSourceKey(sourceKey);
    setPage(1);
  }, [pageSourceKey, sourceKey, setPage]);

  const { total, from, to, lastPage } = usePagination(
    displayEntries.length,
    pageSize,
    pageForKey,
    setPage,
  );

  const pagedEntries = useMemo<import("@/types/anilist/anilist").AniMedia[]>(
    () => paginate(displayEntries, pageForKey, pageSize),
    [displayEntries, pageForKey, pageSize],
  );

  return {
    displayScoreFormat,
    viewerScoreFormat,
    grouped,
    collapsedLists,
    useScrollView,
    effectiveDisplayMode,
    activeEntries,
    filteredEntries,
    displayEntries,
    isLocal,
    localSearchActive,
    pageForKey,
    total,
    from,
    to,
    lastPage,
    pagedEntries,
  };
}

function useLogicPart3({
  queryClient,
  handleCloseModal,
  setViewedFriend,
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
  searchTerms,
  searchHistory,
  queryStats,
  suggestionStats,
  animeIndex,
  animeProfileId,
  suggestionBoost,
  user,
  sort,
  groupByStatus,
  displayMode,
  collapsedNames,
  searchFilters,
  localFilter,
  currentList,
  searchResults,
  globalSort,
  mangaMode,
  page,
  pageSize,
}: {
  queryClient: import("../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB")._;
  handleCloseModal: (name: import("@/types/ui/modals").AnilistModalName) => void;
  setViewedFriend: React.Dispatch<
    React.SetStateAction<import("@/types/anilist/anilist").AniFriend | null>
  >;
  setCurrentList: React.Dispatch<React.SetStateAction<string>>;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  setSearchTerms: React.Dispatch<React.SetStateAction<string>>;
  clearLocalFilter: () => void;
  global: boolean;
  handleReset: () => void;
  source: import("@/types/anilist/anilist").AniListSource;
  openAnimeFromLookup: (id: number) => void;
  showDetail: (anime: import("@/types/anilist/anilist").AniListAnime, fromFilters: boolean) => void;
  detailFromFilters: boolean;
  searchTerms: string;
  searchHistory: string[];
  queryStats: Record<string, import("@/types/search/search").SearchQueryStat>;
  suggestionStats: Record<string, import("@/types/search/search").SearchQueryStat>;
  animeIndex: import("@/types/search/search").SearchAnimeSuggestion[];
  animeProfileId: number | null;
  suggestionBoost: "off" | "strong" | "subtle";
  user: import("@/types/anilist/anilist").AniUser | null;
  sort: import("@/types/anilist/anilist").AniListSort;
  groupByStatus: boolean;
  displayMode: "pagination" | "scroll";
  collapsedNames: string[];
  searchFilters: import("@/types/anilist/anilist").AniListFilters;
  localFilter: import("@/types/anilist/entries").LocalMediaFilter | null;
  currentList: string;
  searchResults: import("@/types/anilist/anilist").AniMedia[];
  globalSort: import("@/types/anilist/anilist").GlobalSort;
  mangaMode: boolean;
  page: number;
  pageSize: number;
}) {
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

  const field = useSearchField({
    query: searchTerms,
    setQuery: setSearchTerms,
    scope: "anilist",
    limit: 8,
    history: searchHistory,
    queryStats,
    suggestionStats,
    animeIndex,
    animeProfileId,
    anilistBoost: suggestionBoost,
  });
  const { deferredQuery: deferredSearchTerms } = field;
  const {
    displayScoreFormat,
    viewerScoreFormat,
    grouped,
    collapsedLists,
    useScrollView,
    effectiveDisplayMode,
    activeEntries,
    filteredEntries,
    displayEntries,
    isLocal,
    localSearchActive,
    pageForKey,
    total,
    from,
    to,
    lastPage,
    pagedEntries,
  } = useLogicPart2({
    source,
    user,
    sort,
    deferredSearchTerms,
    groupByStatus,
    displayMode,
    collapsedNames,
    global,
    searchFilters,
    localFilter,
    currentList,
    searchTerms,
    searchResults,
    globalSort,
    mangaMode,
    page,
    setPage,
    pageSize,
  });

  useEffect(() => {
    setPage((p) => Math.min(p, lastPage));
  }, [lastPage, setPage]);

  return {
    handleDetailsSaved,
    handleAuthSuccess,
    handleAddFriend,
    handleAddManyFriends,
    handleOpenFriend,
    handleBackToSelf,
    handleSelectAnime,
    field,
    displayScoreFormat,
    viewerScoreFormat,
    grouped,
    collapsedLists,
    useScrollView,
    effectiveDisplayMode,
    activeEntries,
    filteredEntries,
    displayEntries,
    isLocal,
    localSearchActive,
    pageForKey,
    total,
    from,
    to,
    lastPage,
    pagedEntries,
  };
}

function useLogicPart4({
  handleCloseModal,
  applyFilters,
}: {
  handleCloseModal: (name: import("@/types/ui/modals").AnilistModalName) => void;
  applyFilters: (filters: import("@/types/anilist/anilist").AniListFilters) => void;
}) {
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
    handleRecsClose,
    handleFriendsClose,
    handleFavouritesClose,
    handleApplyFilters,
    handleStatsClose,
    handleBrowseClose,
    handlePrefetchClose,
  };
}

function useLogicPart5() {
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
  const {
    handleListCollapse,
    globalSort,
    setGlobalSort,
    page,
    setPage,
    pageSize,
    suggestionBoost,
    scrollRef,
    applyFilters,
    fetchNextSearchPage,
    global,
    handleClearSearch,
    handleGenre,
    handleReset,
    handleSeason,
    hasNextSearchPage,
    loadingSearch,
    loadingSearchMore,
    searchFilters,
    searchMode,
    searchResults,
    searchTag,
    searchTerms,
    setSearchTerms,
    localFilter,
    handleDetailTag,
    handleDetailStudio,
    clearLocalFilter,
    searchLocalGlobally,
    handleSelectList,
    handleGlobalMode,
  } = useLogicPart1({ lists, setCurrentList });

  const handleResetMode = useCallback<() => void>(() => {
    clearLocalFilter();
    handleReset();
  }, [handleReset, clearLocalFilter]);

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
    handleListCollapse,
    globalSort,
    setGlobalSort,
    page,
    setPage,
    pageSize,
    suggestionBoost,
    scrollRef,
    applyFilters,
    fetchNextSearchPage,
    global,
    handleClearSearch,
    handleGenre,
    handleReset,
    handleSeason,
    hasNextSearchPage,
    loadingSearch,
    loadingSearchMore,
    searchFilters,
    searchMode,
    searchResults,
    searchTag,
    searchTerms,
    setSearchTerms,
    localFilter,
    handleDetailTag,
    handleDetailStudio,
    clearLocalFilter,
    searchLocalGlobally,
    handleSelectList,
    handleGlobalMode,
    handleResetMode,
  };
}

function useLogicPart6() {
  const {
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
    handleListCollapse,
    globalSort,
    setGlobalSort,
    page,
    setPage,
    pageSize,
    suggestionBoost,
    scrollRef,
    applyFilters,
    fetchNextSearchPage,
    global,
    handleClearSearch,
    handleGenre,
    handleReset,
    handleSeason,
    hasNextSearchPage,
    loadingSearch,
    loadingSearchMore,
    searchFilters,
    searchMode,
    searchResults,
    searchTag,
    searchTerms,
    setSearchTerms,
    localFilter,
    handleDetailTag,
    handleDetailStudio,
    clearLocalFilter,
    searchLocalGlobally,
    handleSelectList,
    handleGlobalMode,
    handleResetMode,
  } = useLogicPart5();

  useResolvedHotkeys<"tab-prev" | "tab-next">(
    [
      { id: "tab-prev", chord: "Shift+BracketLeft", repeat: "once", keybindId: "tab.prev" },
      { id: "tab-next", chord: "Shift+BracketRight", repeat: "once", keybindId: "tab.next" },
    ],
    {
      ignore: (event) => ignoreTabCycle(event),
      onAction: (id) => {
        const next = stepTabId(listIds, currentList, id === "tab-next" ? 1 : -1);

        if (next) handleSelectList(next);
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
  } = useAnilistDetail(lists);

  const source = useAnilistSource({
    entryLookup,
    favouriteIds,
    favourites,
    friend: viewedFriend,
    friendData: viewedFriend
      ? {
          displayFavouriteIds: friendData.displayFavouriteIds,
          entryLookup: friendData.entryLookup,
          favourites: friendData.favourites,
          lists: friendData.lists,
          profile: friendData.profile,
        }
      : null,
    lists,
    user,
  });

  const { handleRandomFromList } = useAnilistRandom(
    source.lists,
    currentList,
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
    hasFavourites,
    sort,
    handleSort,
    groupByStatus,
    displayMode,
    collapsedNames,
    handleGroupByStatus,
    handleDisplayMode,
    handleListCollapse,
    globalSort,
    setGlobalSort,
    page,
    setPage,
    pageSize,
    suggestionBoost,
    scrollRef,
    applyFilters,
    fetchNextSearchPage,
    global,
    handleClearSearch,
    handleGenre,
    handleReset,
    handleSeason,
    hasNextSearchPage,
    loadingSearch,
    loadingSearchMore,
    searchFilters,
    searchMode,
    searchResults,
    searchTag,
    searchTerms,
    setSearchTerms,
    localFilter,
    handleDetailTag,
    handleDetailStudio,
    clearLocalFilter,
    searchLocalGlobally,
    handleSelectList,
    handleGlobalMode,
    handleResetMode,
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
