import { useMemo } from "react";

import { filterEntries, sortEntries } from "@/lib/anilist/entries.utils";
import type { LocalMediaFilter } from "@/types/anilist/entries";
import { groupEntriesByList } from "@/lib/anilist/anilist.group.utils";
import type {
  AniListCollection,
  AniListFilters,
  AniListGroup,
  AniListSort,
  AniUser,
} from "@/types/anilist/anilist";

export function useAnilistListView({
  lists,
  sort,
  searchTerms,
  groupByStatus,
  displayMode,
  collapsedNames,
  user,
  global,
  filters,
  mediaFilter,
}: {
  lists: AniListCollection[];
  sort: AniListSort;
  searchTerms: string;
  groupByStatus: boolean;
  displayMode: "scroll" | "pagination";
  collapsedNames: string[];
  user: AniUser | null;
  global: boolean;
  filters?: AniListFilters;
  mediaFilter?: LocalMediaFilter | null;
}): {
  grouped: AniListGroup[] | null;
  collapsedLists: Set<string>;
  useScrollView: boolean;
  effectiveDisplayMode: "scroll" | "pagination";
} {
  const grouped = useMemo<AniListGroup[] | null>(() => {
    if (!groupByStatus || !user || global) return null;
    const flat = lists.flatMap((list) => list.entries);
    const filtered = filterEntries(flat, searchTerms, false, filters, mediaFilter);

    return groupEntriesByList(sortEntries(filtered, sort.dir, sort.key), lists);
  }, [groupByStatus, user, global, lists, searchTerms, sort, filters, mediaFilter]);
  const collapsedLists = useMemo<Set<string>>(() => new Set(collapsedNames), [collapsedNames]);
  const useScrollView = grouped !== null || (displayMode === "scroll" && !!user && !global);
  const effectiveDisplayMode = grouped !== null ? "scroll" : displayMode;

  return { grouped, collapsedLists, useScrollView, effectiveDisplayMode };
}
