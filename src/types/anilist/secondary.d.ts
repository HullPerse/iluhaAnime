import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import type {
  ActivityDetailBundle,
  AniFriend,
  AniFriendMinimal,
  AniListCollection,
  AniListFilters,
  AniListModalViews,
  AniRecommendation,
  AniUser,
  AniUserProfile,
  FavouriteAnime,
  FavouritePeople,
} from "@/types/anilist/anilist";
import type { EntryLookup } from "@/types/anilist/entries";
import type { RandomDiscovery } from "@/types/core/discovery";

export interface AccountModalsProps {
  views: AniListModalViews;
  onAuthSuccess: (user: AniUser) => void;
  onAuthClose: () => void;
  recs: AniRecommendation[];
  watchedIds: Set<number>;
  onRecsClose: () => void;
  onRecsAnime: (id: number) => void;
  userId: number | null;
  selfUser: AniUser | null;
  friendIds: number[];
  lists: AniListCollection[];
  activityTab: "feed" | "calendar" | "notifications" | "mentions" | "airing";
  onActivityClose: () => void;
  activityDetail: ActivityDetailBundle;
  friends: AniFriend[];
  favourites: FavouriteAnime[];
  onAddFriend: (profile: AniUserProfile) => void;
  onAddManyFriends: (friends: AniFriendMinimal[]) => void;
  onRemoveFriend: (id: number) => void;
  onViewFriendLists: (friend: AniFriend) => void;
  detail: ActivityDetailBundle;
  onFriendsClose: () => void;
  people: FavouritePeople;
  isLoggedIn: boolean;
  favouriteStaffIds: Set<number>;
  favouriteCharacterIds: Set<number>;
  onStaffFavouriteToggle: (id: number) => void;
  onCharacterFavouriteToggle: (id: number) => void;
  onFavouritesClose: () => void;
  onFavouritesAnime: (id: number) => void;
}

export interface ExploreModalsProps {
  views: AniListModalViews;
  filters: AniListFilters;
  isLocalFilters: boolean;
  onFiltersApply: (filters: AniListFilters) => void;
  onFiltersReset: () => void;
  onFiltersClose: () => void;
  onFiltersRandom: (filters: AniListFilters) => void;
  randomPending: boolean;
  discovery: RandomDiscovery;
  entryLookup: EntryLookup;
  detail: ActivityDetailBundle;
  lists: AniListCollection[];
  userId: number | null;
  scoreFormat: AnilistScoreFormat;
  onStatsClose: () => void;
  onBrowseClose: () => void;
  animeIds: number[];
  onPrefetchClose: () => void;
}

export type ExtraModalsProps = Omit<AccountModalsProps, "watchedIds"> & ExploreModalsProps;
