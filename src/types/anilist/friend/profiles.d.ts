import type { Dispatch, SetStateAction } from "react";

import type { AniFriend, AniUserProfile } from "@/types/anilist/anilist";

export interface FriendProfilesOptions {
  friends: AniFriend[];
  profiles: Record<number, AniUserProfile>;
  setProfiles: Dispatch<SetStateAction<Record<number, AniUserProfile>>>;
  setSelectedId: Dispatch<SetStateAction<number | null>>;
  setLoading: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string | null>>;
  setProfileError: Dispatch<SetStateAction<string | null>>;
  setRefreshing: Dispatch<SetStateAction<boolean>>;
  setQuery: Dispatch<SetStateAction<string>>;
  onAdd: (profile: AniUserProfile) => void;
}
