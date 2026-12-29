import AniListExtraModals from "@/routes/components/anilist/secondary/modals.anilist";
import { removeAnilistFriend } from "@/store/anilist.store";
import type { AnilistRouteProps } from "@/types/anilist/route";

export function AniListRouteModals({ state }: AnilistRouteProps) {
  const {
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
  } = state;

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
