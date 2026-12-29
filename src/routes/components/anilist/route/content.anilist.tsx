import AniListDetModalHost from "@/routes/components/anilist/detail/host.detail";
import GlobalSearchFooter from "@/routes/components/anilist/global.search.footer.anilist";
import AniListResultsHost from "@/routes/components/anilist/results.host.anilist";
import SpotlightModal from "@/routes/components/anilist/spotlight/modal.spotlight";
import type { AnilistRouteProps } from "@/types/anilist/route";

export function AniListRouteContent({ state }: AnilistRouteProps) {
  const {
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
  } = state;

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
