import ActivityHistoryModal from "@/routes/components/anilist/activity.anilist";
import Auth from "@/routes/components/anilist/auth.anilist";
import AniListFavsModal from "@/routes/components/anilist/favourites.anilist";
import AniListFriendsModal from "@/routes/components/anilist/friends.anilist";
import AniListRecsModal from "@/routes/components/anilist/rec.anilist";
import type { AccountModalsProps } from "@/types/anilist/secondary";

function AniListAccountModals({
  views,
  onAuthSuccess,
  onAuthClose,
  recs,
  watchedIds,
  onRecsClose,
  onRecsAnime,
  userId,
  selfUser,
  friendIds,
  lists,
  activityTab,
  onActivityClose,
  activityDetail,
  friends,
  favourites,
  onAddFriend,
  onAddManyFriends,
  onRemoveFriend,
  onViewFriendLists,
  detail,
  onFriendsClose,
  people,
  isLoggedIn,
  favouriteStaffIds,
  favouriteCharacterIds,
  onStaffFavouriteToggle,
  onCharacterFavouriteToggle,
  onFavouritesClose,
  onFavouritesAnime,
}: AccountModalsProps) {
  return (
    <>
      {views.auth && <Auth onAuth={onAuthSuccess} onClose={onAuthClose} />}

      <AniListRecsModal
        open={views.recs}
        loading={views.recsLoading}
        recommendations={recs}
        watchedIds={watchedIds}
        onClose={onRecsClose}
        onAnimeClick={onRecsAnime}
      />

      {views.activity && userId != null && (
        <ActivityHistoryModal
          userId={userId}
          userName={selfUser?.name ?? null}
          friendIds={friendIds}
          lists={lists}
          initialTab={activityTab}
          onClose={onActivityClose}
          detail={activityDetail}
        />
      )}

      {views.friends && (
        <AniListFriendsModal
          friends={friends}
          selfUser={selfUser}
          selfLists={lists}
          selfFavourites={favourites}
          onAdd={onAddFriend}
          onAddMany={onAddManyFriends}
          onRemove={onRemoveFriend}
          onViewLists={onViewFriendLists}
          detail={detail}
          onClose={onFriendsClose}
        />
      )}

      <AniListFavsModal
        open={views.favourites}
        favourites={favourites}
        people={people}
        isLoggedIn={isLoggedIn}
        favouriteStaffIds={favouriteStaffIds}
        favouriteCharacterIds={favouriteCharacterIds}
        onStaffFavouriteToggle={onStaffFavouriteToggle}
        onCharacterFavouriteToggle={onCharacterFavouriteToggle}
        onClose={onFavouritesClose}
        onAnimeClick={onFavouritesAnime}
      />
    </>
  );
}

export default AniListAccountModals;
