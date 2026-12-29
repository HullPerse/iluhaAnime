import { useEffect, useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

import { useAnilistEntries } from "@/hooks/anilist/derived.hook";
import { useAnilistListView } from "@/hooks/anilist/list.view.hook";
import { usePagination } from "@/hooks/pagination.hook";
import { buildAnilistSourceKey } from "@/lib/anilist/anilist.route.utils";
import { parseScoreFormat, resolveScoreFormat } from "@/lib/anilist/anilist.score.utils";
import { paginate } from "@/lib/core/text/pagination.utils";
import type { LocalMediaFilter } from "@/types/anilist/entries";
import type {
  AniListFilters,
  AniListSort,
  AniListSource,
  AniMedia,
  AniUser,
  GlobalSort,
} from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";

export function useAnilistRouteView({
  source,
  user,
  sort,
  deferredSearchTerms,
  groupByStatus,
  displayMode,
  collapsedNames,
  global,
  searchFilters,
  localFilter,
  currentList,
  searchTerms,
  searchResults,
  globalSort,
  mangaMode,
  page,
  setPage,
  pageSize,
}: {
  source: AniListSource;
  user: AniUser | null;
  sort: AniListSort;
  deferredSearchTerms: string;
  groupByStatus: boolean;
  displayMode: "pagination" | "scroll";
  collapsedNames: string[];
  global: boolean;
  searchFilters: AniListFilters;
  localFilter: LocalMediaFilter | null;
  currentList: string;
  searchTerms: string;
  searchResults: AniMedia[];
  globalSort: GlobalSort;
  mangaMode: boolean;
  page: number;
  setPage: Dispatch<SetStateAction<number>>;
  pageSize: number;
}) {
  const displayScoreFormat = useMemo<AnilistScoreFormat>(
    () =>
      resolveScoreFormat(
        source.mode,
        source.friendProfile?.score_format,
        source.user?.score_format,
      ),
    [source.friendProfile, source.mode, source.user],
  );
  const viewerScoreFormat = useMemo<AnilistScoreFormat>(
    () => parseScoreFormat(user?.score_format),
    [user],
  );
  const { grouped, collapsedLists, useScrollView, effectiveDisplayMode } = useAnilistListView({
    lists: source.lists,
    sort,
    searchTerms: deferredSearchTerms,
    groupByStatus,
    displayMode,
    collapsedNames,
    user,
    global,
    filters: searchFilters,
    mediaFilter: localFilter,
  });
  const { activeEntries, filteredEntries, displayEntries, isLocal, localSearchActive } =
    useAnilistEntries({
      lists: source.lists,
      currentList,
      sort,
      searchTerms,
      filterTerms: deferredSearchTerms,
      global,
      filters: searchFilters,
      localFilter,
      searchResults,
      globalSort,
      grouped: grouped !== null,
    });
  const localFilterSignature = useMemo<string>(() => JSON.stringify(localFilter), [localFilter]);
  const sourceKey = useMemo<string>(
    () =>
      `${mangaMode}|${buildAnilistSourceKey({
        currentList,
        sort,
        searchTerms: deferredSearchTerms,
        global,
        filters: searchFilters,
      })}|${localFilterSignature}`,
    [
      mangaMode,
      currentList,
      sort,
      deferredSearchTerms,
      global,
      searchFilters,
      localFilterSignature,
    ],
  );
  const [pageSourceKey, setPageSourceKey] = useState<string>(sourceKey);
  const pageForKey = pageSourceKey === sourceKey ? page : 1;
  useEffect(() => {
    if (pageSourceKey === sourceKey) return;
    setPageSourceKey(sourceKey);
    setPage(1);
  }, [pageSourceKey, sourceKey, setPage]);

  const { total, from, to, lastPage } = usePagination(
    displayEntries.length,
    pageSize,
    pageForKey,
    setPage,
  );

  const pagedEntries = useMemo<AniMedia[]>(
    () => paginate(displayEntries, pageForKey, pageSize),
    [displayEntries, pageForKey, pageSize],
  );

  return {
    displayScoreFormat,
    viewerScoreFormat,
    grouped,
    collapsedLists,
    useScrollView,
    effectiveDisplayMode,
    activeEntries,
    filteredEntries,
    displayEntries,
    isLocal,
    localSearchActive,
    pageForKey,
    total,
    from,
    to,
    lastPage,
    pagedEntries,
  };
}
