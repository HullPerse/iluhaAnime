import { keepPreviousData, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { torrentApi } from "@/api/torrent.api";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useSearchActions } from "@/hooks/search/query/actions.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { searchProxyUrl } from "@/lib/core/system/proxy.utils";
import { isError as isErrorInstance } from "@hullperse/hp_utils/is";
import { setResultSource } from "@/store/search.store";
import type { SearchResultsOptions } from "@/types/search/query/hooks";
import type { Anime } from "@/types/torrent/torrent";

export function useSearchResults({
  source,
  submittedQuery,
  searchRequest,
  nyaaPage,
  serverSideSort,
  sortBy,
  sortDirection,
  searchProxyUrls,
  fetchSourceRef,
  setMagnets,
  setLoadingMagnet,
  setMaxPage,
  setNyaaPage,
  setSearchParams,
  setSubmittedQuery,
  setRawQuery,
  rawQuery,
  filters,
  isPagedSource,
  searchResultsPerPage,
  maxPage,
  setSource,
  setSelectedTorrent,
  magnetsRef,
}: SearchResultsOptions) {
  const queryClient = useQueryClient();
  const serverSort = serverSideSort && sortBy !== "relevance";
  const queryKey = useMemo<
    readonly ["animeScraper", string, string, number, number, string | null, string | null, string]
  >(
    () =>
      queryKeys.torrentSearch(
        source,
        submittedQuery,
        searchRequest,
        nyaaPage,
        serverSort ? sortBy : null,
        serverSort ? sortDirection : null,
        searchProxyUrl(searchProxyUrls, source),
      ),
    [
      source,
      submittedQuery,
      searchRequest,
      nyaaPage,
      sortBy,
      sortDirection,
      searchProxyUrls,
      serverSort,
    ],
  );

  const fetchBySource = (): Promise<Anime[]> => {
    fetchSourceRef.current = source;

    return torrentApi.searchBySource(source, {
      query: submittedQuery,
      page: nyaaPage,
      sort: serverSort ? sortBy : undefined,
      order: serverSort ? sortDirection : undefined,
    });
  };

  const { data, isLoading, isFetching, isError, error, refetch } = useAppQuery("slow", {
    queryKey,
    queryFn: fetchBySource,
    enabled: Boolean(submittedQuery),
    retry: false,
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (!isFetching && data !== undefined && fetchSourceRef.current !== null) {
      setResultSource(fetchSourceRef.current);
    }
  }, [data, isFetching, fetchSourceRef]);

  useEffect(() => {
    if (!isError || source !== "rutracker") return;
    const message = isErrorInstance(error) ? error.message : String(error ?? "");

    if (!message.trim().startsWith("blocked:")) return;
    queryClient.setQueryData<{ rutracker: boolean; nekobt: boolean }>(
      queryKeys.searchSessionsScope(),
      (current) => (current ? { ...current, rutracker: false } : current),
    );
  }, [error, isError, queryClient, source]);

  useEffect(() => {
    const condition = !submittedQuery || !data || data.length > 0 || nyaaPage <= 1;

    if (condition) return;
    const steppedBack = nyaaPage - 1;
    setMaxPage((current) => Math.min(current, steppedBack));
    setNyaaPage((page) => (page <= steppedBack ? page : steppedBack));
  }, [data, nyaaPage, submittedQuery, setNyaaPage, setMaxPage]);

  const actions = useSearchActions({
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
  });

  return {
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
    ...actions,
  };
}
