import { keepPreviousData, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { torrentApi } from "@/api/torrent.api";
import { SOURCE_INFOS } from "@/config/search/search.sources.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useSearchField } from "@/hooks/search/field.hook";
import { useSearchSessions } from "@/hooks/search/sessions.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { countActiveFilters } from "@/lib/search/search.filters.utils";
import {
  filterAnimeResults,
  getVisibleSources,
  sortAnimeResults,
  dedupAnimeResults,
} from "@/lib/core/text/results.utils";
import {
  isPagedSearchSource,
  resolveInitialSource,
  serverSideSortSource,
} from "@/lib/search/search.route.utils";
import { spellSuggestReason } from "@/lib/search/search.resolve.utils";
import { parseTorrentTags, torrentTagsToFilters } from "@/lib/torrent/torrent.tags.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { copyMagnet, downloadMagnet, openMagnet } from "@/lib/torrent/magnet.utils";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { isError as isErrorInstance } from "@hullperse/hp_utils/is";
import {
  resetSearchFilters as resetFilters,
  searchAtoms,
  setCrossSearchQuery,
  setResultSource,
  setSearchFilters as setFilters,
  setSearchSortBy as setSortBy,
  setSearchSortDir as setSortDirection,
} from "@/store/search.store";
import { setPresenceSearching } from "@/store/presence.store";
import { settingsAtoms } from "@/store/settings.store";
import { searchProxyUrl } from "@/lib/core/system/proxy.utils";
import type {
  SearchSessionsData,
  SelectedSearchTorrent,
  SearchQueryController,
  Source,
} from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";

export function useSearchQuery(): SearchQueryController {
  const {
    searchResultsPerPage,
    searchSymSpellEnabled,
    sourceOptions,
    searchParams,
    setSearchParams,
    submittedQuery,
    setSubmittedQuery,
    setSearchRequest,
    source,
    setSource,
    resultSource,
    showLogin,
    setShowLogin,
    showEraiLogin,
    setShowEraiLogin,
    showApiModal,
    setShowApiModal,
    magnets,
    setMagnets,
    loadingMagnet,
    setLoadingMagnet,
    magnetsRef,
    sourceRef,
    resultSourceRef,
    nyaaPage,
    setNyaaPage,
    setMaxPage,
    showFilters,
    setShowFilters,
    selectedTorrent,
    setSelectedTorrent,
    sortBy,
    sortDirection,
    filters,
    rutrackerAuth,
    nekobtAuth,
    eraiAuth,
    isPagedSource,
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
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
  } = useLogicPart3();
  const downloadMagnetFor = useCallback<(item: Anime) => Promise<void>>(
    (item: Anime) =>
      downloadMagnet(
        item,
        magnetsRef.current,
        setMagnets,
        setLoadingMagnet,
        resultSourceRef.current ?? sourceRef.current,
      ),
    [sourceRef, resultSourceRef, magnetsRef, setMagnets, setLoadingMagnet],
  );

  const field = useSearchField({
    scope: "torrent",
    query: searchParams,
    setQuery: setSearchParams,
    onSubmit: (query) => {
      applySubmitQuery(query);
    },
  });
  const animeIndex = useCell(searchAtoms.animeIndex);
  const searchHistory = useCell(searchAtoms.history);
  const didYouMean = useMemo<string | null>(() => {
    if (!submittedQuery || isLoading || (data?.length ?? 0) > 0) return null;

    return (
      spellSuggestReason(submittedQuery, {
        animeIndex,
        history: searchHistory,
        symSpell: searchSymSpellEnabled,
      })?.correction ?? null
    );
  }, [submittedQuery, isLoading, data, searchHistory, animeIndex, searchSymSpellEnabled]);
  const applySubmitQuery = useCallback<(query: string) => void>(
    (query: string) => {
      const { cleanQuery, tags } = parseTorrentTags(query);
      const text = cleanQuery || query.trim();

      if (tags.length > 0) {
        const mapped = torrentTagsToFilters(tags);

        if (Object.keys(mapped.filters).length > 0) setFilters(mapped.filters);
        setSearchParams(text);

        if (mapped.source) {
          setSource(mapped.source);
          setNyaaPage(1);
        }
      }

      setSubmittedQuery(text);
      setSearchRequest((request) => request + 1);
      setMaxPage(Number.POSITIVE_INFINITY);
    },
    [setMaxPage, setSearchRequest, setSearchParams, setNyaaPage, setSource, setSubmittedQuery],
  );

  const applyDidYouMean = () => {
    if (!didYouMean) return;
    setSearchParams(didYouMean);
    applySubmitQuery(didYouMean);
  };

  return {
    source,
    resultSource,
    sourceOptions,
    isLoading,
    isFetching,
    searchParams,
    submittedQuery,
    didYouMean,
    applyDidYouMean,
    field,
    handleSearch: field.handleSubmit,
    resetSearch,
    changeSource,
    sortBy,
    sortDirection,
    setSortBy,
    toggleSortDirection,
    filters,
    setFilters,
    resetFilters,
    activeFilterCount,
    showFilters,
    setShowFilters,
    isError,
    error,
    refetch,
    data,
    displayItems,
    isPagedSource,
    pageFull,
    nyaaPage,
    setNyaaPage,
    resultsPerPage: searchResultsPerPage,
    rutrackerAuth,
    nekobtAuth,
    eraiAuth,
    showLogin,
    showEraiLogin,
    showApiModal,
    setShowLogin,
    setShowEraiLogin,
    setShowApiModal,
    handleLogout,
    handleNekoBtLogout,
    handleEraiLogout,
    onAuthenticated,
    magnets,
    loadingMagnet,
    copyMagnetFor,
    openMagnetFor,
    downloadMagnetFor,
    selectedTorrent,
    setSelectedTorrent,
  };
}

function useLogicPart1({
  setSearchParams,
  setSubmittedQuery,
  setMaxPage,
  data,
  filters,
  serverSideSort,
  sortBy,
  sortDirection,
  isPagedSource,
  searchResultsPerPage,
  nyaaPage,
  maxPage,
  queryClient,
  setSource,
  setNyaaPage,
  setSelectedTorrent,
  magnetsRef,
  setMagnets,
  setLoadingMagnet,
}: {
  setSearchParams: React.Dispatch<React.SetStateAction<string>>;
  setSubmittedQuery: React.Dispatch<React.SetStateAction<string>>;
  setMaxPage: React.Dispatch<React.SetStateAction<number>>;
  data: import("@/types/torrent/torrent").Anime[] | undefined;
  filters: import("@/types/search/search").SearchFilters;
  serverSideSort: boolean;
  sortBy: import("@/types/search/search").SortKey;
  sortDirection: import("@/types/search/search").SortDirection;
  isPagedSource: boolean;
  searchResultsPerPage: number;
  nyaaPage: number;
  maxPage: number;
  queryClient: import("../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB")._;
  setSource: React.Dispatch<React.SetStateAction<import("@/types/search/search").Source>>;
  setNyaaPage: React.Dispatch<React.SetStateAction<number>>;
  setSelectedTorrent: React.Dispatch<
    React.SetStateAction<import("@/types/search/search").SelectedSearchTorrent | null>
  >;
  magnetsRef: React.RefObject<Record<string, string>>;
  setMagnets: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setLoadingMagnet: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
}) {
  const filtered = useMemo<Anime[] | undefined>(
    () => filterAnimeResults(data, filters),
    [data, filters],
  );

  const sorted = useMemo<Anime[] | undefined>(
    () => (serverSideSort ? filtered : sortAnimeResults(filtered, sortBy, sortDirection)),
    [filtered, sortBy, sortDirection, serverSideSort],
  );

  const deduped = useMemo<Anime[] | undefined>(() => dedupAnimeResults(sorted), [sorted]);

  const displayItems = useMemo<Anime[] | undefined>(
    () => (isPagedSource ? deduped?.slice(0, searchResultsPerPage) : deduped),
    [deduped, isPagedSource, searchResultsPerPage],
  );

  const pageFull =
    isPagedSource && (data?.length ?? 0) >= searchResultsPerPage && nyaaPage < maxPage;

  const activeFilterCount = useMemo<number>(() => countActiveFilters(filters), [filters]);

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
    setSource(value as Source);
    setNyaaPage(1);
    setMaxPage(Number.POSITIVE_INFINITY);
    setSubmittedQuery("");
    resetFilters();
  };

  const resetSearch = () => {
    setSearchParams("");
    setSubmittedQuery("");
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

function useLogicPart2({
  source,
  submittedQuery,
  searchRequest,
  nyaaPage,
  serverSideSort,
  sortBy,
  sortDirection,
  searchProxyUrls,
  fetchSourceRef,
  queryClient,
  setMagnets,
  setLoadingMagnet,
  setMaxPage,
  setNyaaPage,
  setSearchParams,
  setSubmittedQuery,
  filters,
  isPagedSource,
  searchResultsPerPage,
  maxPage,
  setSource,
  setSelectedTorrent,
  magnetsRef,
}: {
  source: import("@/types/search/search").Source;
  submittedQuery: string;
  searchRequest: number;
  nyaaPage: number;
  serverSideSort: boolean;
  sortBy: import("@/types/search/search").SortKey;
  sortDirection: import("@/types/search/search").SortDirection;
  searchProxyUrls: Record<string, string>;
  fetchSourceRef: React.RefObject<import("@/types/search/search").Source | null>;
  queryClient: import("../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB")._;
  setMagnets: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setLoadingMagnet: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setMaxPage: React.Dispatch<React.SetStateAction<number>>;
  setNyaaPage: React.Dispatch<React.SetStateAction<number>>;
  setSearchParams: React.Dispatch<React.SetStateAction<string>>;
  setSubmittedQuery: React.Dispatch<React.SetStateAction<string>>;
  filters: import("@/types/search/search").SearchFilters;
  isPagedSource: boolean;
  searchResultsPerPage: number;
  maxPage: number;
  setSource: React.Dispatch<React.SetStateAction<import("@/types/search/search").Source>>;
  setSelectedTorrent: React.Dispatch<
    React.SetStateAction<import("@/types/search/search").SelectedSearchTorrent | null>
  >;
  magnetsRef: React.RefObject<Record<string, string>>;
}) {
  const queryKey = useMemo<
    readonly ["animeScraper", string, string, number, number, string | null, string | null, string]
  >(
    () =>
      queryKeys.torrentSearch(
        source,
        submittedQuery,
        searchRequest,
        nyaaPage,
        serverSideSort ? sortBy : null,
        serverSideSort ? sortDirection : null,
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
      serverSideSort,
    ],
  );

  const fetchBySource = (): Promise<Anime[]> => {
    fetchSourceRef.current = source;

    return torrentApi.searchBySource(source, {
      query: submittedQuery,
      page: nyaaPage,
      sort: sortBy,
      order: sortDirection,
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

  const {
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
  } = useLogicPart1({
    setSearchParams,
    setSubmittedQuery,
    setMaxPage,
    data,
    filters,
    serverSideSort,
    sortBy,
    sortDirection,
    isPagedSource,
    searchResultsPerPage,
    nyaaPage,
    maxPage,
    queryClient,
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

function useLogicPart3() {
  const defaultSource = useCell(settingsAtoms.defaultSearchSource);
  const visibleSources = useCell(settingsAtoms.visibleSources);
  const searchResultsPerPage = useCell(settingsAtoms.searchResultsPerPage);
  const searchProxyUrls = useCell(settingsAtoms.searchProxyUrls);
  const searchSymSpellEnabled = useCell(settingsAtoms.searchSymSpellEnabled);

  const sourceOptions = useMemo<{ value: Source; label: string }[]>(
    () => getVisibleSources(visibleSources, SOURCE_INFOS),
    [visibleSources],
  );

  const initialSource = resolveInitialSource(visibleSources, defaultSource) as Source;

  const [searchParams, setSearchParams] = useState<string>("");
  const [submittedQuery, setSubmittedQuery] = useState<string>("");
  const [searchRequest, setSearchRequest] = useState<number>(0);
  const [source, setSource] = useState<Source>(initialSource);
  const resultSource = useCell(searchAtoms.resultSource);
  const fetchSourceRef = useRef<Source | null>(null);
  const [lastDefaultSource, setLastDefaultSource] = useState<string>(defaultSource);
  const queryClient = useQueryClient();
  const [showLogin, setShowLogin] = useState<boolean>(false);
  const [showEraiLogin, setShowEraiLogin] = useState<boolean>(false);
  const [showApiModal, setShowApiModal] = useState<boolean>(false);
  const [magnets, setMagnets] = useState<Record<string, string>>({});
  const [loadingMagnet, setLoadingMagnet] = useState<Record<string, boolean>>({});
  const magnetsRef = useRef<Record<string, string>>(magnets);
  const sourceRef = useRef<Source>(source);
  const resultSourceRef = useRef<Source | null>(resultSource);
  useEffect(() => {
    magnetsRef.current = magnets;
    sourceRef.current = source;
    resultSourceRef.current = resultSource;
  }, [magnets, source, resultSource]);
  const [nyaaPage, setNyaaPage] = useState<number>(1);
  const [maxPage, setMaxPage] = useState<number>(Number.POSITIVE_INFINITY);
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [selectedTorrent, setSelectedTorrent] = useState<SelectedSearchTorrent | null>(null);

  if (lastDefaultSource !== defaultSource) {
    setLastDefaultSource(defaultSource);
    setSource(resolveInitialSource(visibleSources, defaultSource) as Source);
    setSubmittedQuery("");
    setNyaaPage(1);
    setMaxPage(Number.POSITIVE_INFINITY);
  }

  useEffect(() => {
    setPresenceSearching(submittedQuery.trim().length > 0);

    return () => setPresenceSearching(false);
  }, [submittedQuery]);

  const sortBy = useCell(searchAtoms.sortBy);
  const sortDirection = useCell(searchAtoms.sortDirection);
  const filters = useCell(searchAtoms.filters);

  const crossSearchQuery = useCell(searchAtoms.crossSearchQuery);

  useEffect(() => {
    if (crossSearchQuery) {
      const query = crossSearchQuery.trim();
      setSearchParams(crossSearchQuery);
      setSubmittedQuery(query);
      setSearchRequest((request) => request + 1);
      setMaxPage(Number.POSITIVE_INFINITY);
      setCrossSearchQuery(null);
    }
  }, [crossSearchQuery, setSearchParams, setSubmittedQuery, setSearchRequest, setMaxPage]);

  useEffect(() => {
    setMagnets({});
    setLoadingMagnet({});
  }, [setMagnets, setLoadingMagnet]);

  const { rutrackerAuth, nekobtAuth, eraiAuth } = useSearchSessions(source);

  useEffect(() => {
    if (!visibleSources.includes(source) && visibleSources.length > 0) {
      setSource(visibleSources[0] as Source);
      setNyaaPage(1);
    }
  }, [visibleSources, source]);

  const isPagedSource = isPagedSearchSource(source);
  const serverSideSort = serverSideSortSource(source);
  const {
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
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
  } = useLogicPart2({
    source,
    submittedQuery,
    searchRequest,
    nyaaPage,
    serverSideSort,
    sortBy,
    sortDirection,
    searchProxyUrls,
    fetchSourceRef,
    queryClient,
    setMagnets,
    setLoadingMagnet,
    setMaxPage,
    setNyaaPage,
    setSearchParams,
    setSubmittedQuery,
    filters,
    isPagedSource,
    searchResultsPerPage,
    maxPage,
    setSource,
    setSelectedTorrent,
    magnetsRef,
  });

  return {
    searchResultsPerPage,
    searchSymSpellEnabled,
    sourceOptions,
    searchParams,
    setSearchParams,
    submittedQuery,
    setSubmittedQuery,
    setSearchRequest,
    source,
    setSource,
    resultSource,
    showLogin,
    setShowLogin,
    showEraiLogin,
    setShowEraiLogin,
    showApiModal,
    setShowApiModal,
    magnets,
    setMagnets,
    loadingMagnet,
    setLoadingMagnet,
    magnetsRef,
    sourceRef,
    resultSourceRef,
    nyaaPage,
    setNyaaPage,
    setMaxPage,
    showFilters,
    setShowFilters,
    selectedTorrent,
    setSelectedTorrent,
    sortBy,
    sortDirection,
    filters,
    rutrackerAuth,
    nekobtAuth,
    eraiAuth,
    isPagedSource,
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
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
