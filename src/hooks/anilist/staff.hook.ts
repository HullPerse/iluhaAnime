import { anilistApi } from "@/api/anilist.api";
import { useAppInfiniteQuery } from "@/hooks/app.query.hook";
import { isArray } from "@hullperse/hp_utils/is";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";

export function useStaffPage(
  key: string,
  id: number,
  list: "characters" | "media",
  pageParamName: "page" | "charPage",
  pageSize: number,
) {
  return useAppInfiniteQuery("slow", {
    queryKey: queryKeys.staffDetail(id, key, pageParamName),
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      anilistApi.getStaffCharacters(
        id,
        pageParamName === "page" ? pageParam : 1,
        pageParamName === "charPage" ? pageParam : 1,
      ),
    getNextPageParam: (lastPage, pages) =>
      (isArray(lastPage?.[list]) ? lastPage[list].length : 0) < pageSize
        ? undefined
        : pages.length + 1,
  });
}
