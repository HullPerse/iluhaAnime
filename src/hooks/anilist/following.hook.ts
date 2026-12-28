import { toError } from "@hullperse/hp_utils/attempt";
import { anilistApi } from "@/api/anilist.api";
import { useAppInfiniteQuery } from "@/hooks/app.query.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import type { AniFriendMinimal } from "@/types/anilist/anilist";

const FOLLOWING_PER_PAGE = 25;

function messageOf(error: unknown): string | null {
  if (error == null) return null;

  return toError(error).message;
}

export function useAnilistFollowing(userId: number | null, enabled: boolean) {
  const query = useAppInfiniteQuery("slow", {
    queryKey: queryKeys.anilistFollowing(userId),
    enabled: enabled && userId != null,
    retry: 1,
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      anilistApi.getFollowing(userId as number, pageParam, FOLLOWING_PER_PAGE),
    getNextPageParam: (lastPage, _allPages, lastPageParam) =>
      lastPage.has_next_page ? lastPageParam + 1 : undefined,
  });
  const users: AniFriendMinimal[] = (query.data?.pages ?? []).flatMap((page) => page.users);

  return {
    users,
    total: query.data?.pages[0]?.total ?? null,
    isLoading: query.isLoading,
    isFetchingMore: query.isFetchingNextPage,
    hasMore: query.hasNextPage ?? false,
    error: messageOf(query.error),
    loadMore: () => {
      ignore(query.fetchNextPage());
    },
    retry: () => {
      ignore(query.refetch());
    },
  };
}
