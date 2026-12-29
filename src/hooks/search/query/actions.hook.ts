import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import { torrentApi } from "@/api/torrent.api";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import {
  dedupAnimeResults,
  filterAnimeResults,
  sortAnimeResults,
} from "@/lib/core/text/results.utils";
import { copyMagnet, openMagnet } from "@/lib/torrent/magnet.utils";
import { parseSearchQuery } from "@/lib/search/query.parse.utils";
import { countActiveFilters, countQueryConstraints } from "@/lib/search/search.filters.utils";
import { isSearchSource } from "@/lib/search/search.route.utils";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import {
  resetSearchFilters as resetFilters,
  setSearchSortDir as setSortDirection,
} from "@/store/search.store";
import type { ParsedSearchQuery } from "@/types/search/query";
import type { SearchActionsOptions } from "@/types/search/query/hooks";
import type { SearchSessionsData } from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";

export function useSearchActions({
  setSearchParams,
  setSubmittedQuery,
  setRawQuery,
  setMaxPage,
  data,
  rawQuery,
  filters,
  serverSideSort,
  sortBy,
  sortDirection,
  isPagedSource,
  searchResultsPerPage,
  nyaaPage,
  maxPage,
  setSource,
  setNyaaPage,
  setSelectedTorrent,
  magnetsRef,
  setMagnets,
  setLoadingMagnet,
}: SearchActionsOptions) {
  const queryClient = useQueryClient();
  const parsedQuery = useMemo<ParsedSearchQuery>(() => parseSearchQuery(rawQuery), [rawQuery]);
  const filtered = useMemo<Anime[] | undefined>(
    () => filterAnimeResults(data, filters, parsedQuery),
    [data, filters, parsedQuery],
  );

  const sorted = useMemo<Anime[] | undefined>(
    () =>
      serverSideSort && sortBy !== "relevance"
        ? filtered
        : sortAnimeResults(filtered, sortBy, sortDirection, parsedQuery),
    [filtered, sortBy, sortDirection, serverSideSort, parsedQuery],
  );

  const deduped = useMemo<Anime[] | undefined>(
    () => dedupAnimeResults(sorted, parsedQuery),
    [sorted, parsedQuery],
  );

  const displayItems = useMemo<Anime[] | undefined>(
    () => (isPagedSource ? deduped?.slice(0, searchResultsPerPage) : deduped),
    [deduped, isPagedSource, searchResultsPerPage],
  );

  const pageFull =
    isPagedSource && (data?.length ?? 0) >= searchResultsPerPage && nyaaPage < maxPage;

  const activeFilterCount = useMemo<number>(
    () => countActiveFilters(filters) + countQueryConstraints(parsedQuery),
    [filters, parsedQuery],
  );

  const setSession = (key: keyof SearchSessionsData, value: boolean) => {
    queryClient.setQueriesData<SearchSessionsData>(
      { queryKey: queryKeys.searchSessionsScope() },
      (current) => (current ? { ...current, [key]: value } : current),
    );
  };

  const runLogout = async (key: keyof SearchSessionsData, logout: () => Promise<void>) => {
    setSession(key, false);
    const [, error] = await attempt(logout());

    if (error) {
      setSession(key, true);
      reportBackgroundError(`search.logout.${key}`, error);

      return;
    }

    setSession(key, false);
  };

  const handleLogout = () => runLogout("rutracker", () => torrentApi.rutrackerLogout());
  const handleNekoBtLogout = () => runLogout("nekobt", () => torrentApi.nekobtLogout());
  const handleEraiLogout = () => runLogout("erai", () => torrentApi.eraiLogout());

  const onAuthenticated = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.searchSessionsScope() });

  const changeSource = (value: string) => {
    if (!isSearchSource(value)) return;
    setSource(value);
    setNyaaPage(1);
    setMaxPage(Number.POSITIVE_INFINITY);
    setSubmittedQuery("");
    setRawQuery("");
    resetFilters();
  };

  const resetSearch = () => {
    setSearchParams("");
    setSubmittedQuery("");
    setRawQuery("");
    setNyaaPage(1);
    setMaxPage(Number.POSITIVE_INFINITY);
    setSelectedTorrent(null);
    queryClient.removeQueries({ queryKey: queryKeys.torrentSearchScope() });
  };

  const toggleSortDirection = () => setSortDirection(sortDirection === "desc" ? "asc" : "desc");

  const copyMagnetFor = useCallback<(item: Anime) => Promise<void>>(
    (item: Anime) => copyMagnet(item, magnetsRef.current, setMagnets, setLoadingMagnet),
    [setMagnets, magnetsRef, setLoadingMagnet],
  );
  const openMagnetFor = useCallback<(item: Anime) => Promise<void>>(
    (item: Anime) => openMagnet(item, magnetsRef.current, setMagnets, setLoadingMagnet),
    [setMagnets, magnetsRef, setLoadingMagnet],
  );

  return {
    displayItems,
    pageFull,
    activeFilterCount,
    handleLogout,
    handleNekoBtLogout,
    handleEraiLogout,
    onAuthenticated,
    changeSource,
    resetSearch,
    toggleSortDirection,
    copyMagnetFor,
    openMagnetFor,
  };
}
