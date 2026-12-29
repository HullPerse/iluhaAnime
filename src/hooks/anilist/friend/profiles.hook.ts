import { anilistApi } from "@/api/anilist.api";
import { hasFreshCachedProfile } from "@/lib/core/anilist/friends.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { cacheAnilistProfile } from "@/store/anilist.store";
import type { AniFriend } from "@/types/anilist/anilist";
import type { FriendProfilesOptions } from "@/types/anilist/friend/profiles";
import { attempt } from "@hullperse/hp_utils/attempt";

export function useFriendProfiles({
  friends,
  profiles,
  setProfiles,
  setSelectedId,
  setLoading,
  setError,
  setProfileError,
  setRefreshing,
  setQuery,
  onAdd,
}: FriendProfilesOptions) {
  const fetchProfile = async (friend: AniFriend, force = false): Promise<void> => {
    setRefreshing(true);
    setProfileError(null);
    await (async () => {
      const [profile, fetchError] = await attempt(anilistApi.getProfile(friend.id));

      if (fetchError) {
        if (force || !friend.profile) setProfileError(fetchError.message);

        return;
      }

      setProfiles((current) => ({ ...current, [profile.id]: profile }));
      cacheAnilistProfile(profile);
    })().finally(() => {
      setRefreshing(false);
    });
  };

  const selectFriend = (friend: AniFriend) => {
    setSelectedId(friend.id);
    setProfileError(null);

    if (!profiles[friend.id] && friend.profile) {
      const cached = friend.profile;
      setProfiles((current) => ({ ...current, [friend.id]: cached }));
    }

    if (!hasFreshCachedProfile(friend)) ignore(fetchProfile(friend));
  };

  const loadProfile = async (value: string, force = false) => {
    const input = value.trim();

    if (!input) return;
    const id = /^\d+$/.test(input) ? Number(input) : undefined;
    const cachedFriend = friends.find((friend) =>
      id === undefined
        ? friend.name.toLocaleLowerCase() === input.toLocaleLowerCase()
        : friend.id === id,
    );

    if (!force && cachedFriend) {
      selectFriend(cachedFriend);
      setQuery("");

      return;
    }

    setLoading(true);
    setError(null);
    await (async () => {
      const [profile, fetchError] = await attempt(
        anilistApi.getProfile(id, id === undefined ? input : undefined),
      );

      if (fetchError) setError(fetchError.message);
      else {
        setProfiles((current) => ({ ...current, [profile.id]: profile }));
        setSelectedId(profile.id);
        onAdd(profile);
        setQuery("");
      }
    })().finally(() => {
      setLoading(false);
    });
  };

  return { fetchProfile, selectFriend, loadProfile };
}
