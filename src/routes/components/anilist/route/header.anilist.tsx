import { resolveAniListView } from "@/lib/anilist/anilist.route.utils";
import AniListGlobalSortBar from "@/routes/components/anilist/global.sort.bar.anilist";
import { AniListMediaMode } from "@/routes/components/anilist/media.mode.anilist";
import AniListProfSecs from "@/routes/components/anilist/profile.sections.anilist";
import AniListSearchToolbar from "@/routes/components/anilist/search.toolbar.anilist";
import AniListStateViews from "@/routes/components/anilist/state.views.anilist";
import type { AnilistRouteProps } from "@/types/anilist/route";

export function AniListRouteHeader({ state }: AnilistRouteProps) {
  const {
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
  } = state;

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
