import { useCell } from "@hullperse/hp_utils/react";
import { useEffect, useMemo, useRef, useState } from "react";

import { SOURCE_INFOS } from "@/config/search/search.sources.config";
import { useSearchSessions } from "@/hooks/search/sessions.hook";
import { getVisibleSources } from "@/lib/core/text/results.utils";
import {
  isPagedSearchSource,
  isSearchSource,
  resolveInitialSource,
  serverSideSortSource,
} from "@/lib/search/search.route.utils";
import { setPresenceSearching } from "@/store/presence.store";
import { searchAtoms, setCrossSearchQuery } from "@/store/search.store";
import { settingsAtoms } from "@/store/settings.store";
import type { SelectedSearchTorrent, Source } from "@/types/search/search";

export function useSearchQueryState() {
  const defaultSource = useCell(settingsAtoms.defaultSearchSource);
  const visibleSources = useCell(settingsAtoms.visibleSources);
  const searchResultsPerPage = useCell(settingsAtoms.searchResultsPerPage);
  const searchProxyUrls = useCell(settingsAtoms.searchProxyUrls);
  const searchSymSpellEnabled = useCell(settingsAtoms.searchSymSpellEnabled);

  const sourceOptions = useMemo<{ value: Source; label: string }[]>(
    () => getVisibleSources(visibleSources, SOURCE_INFOS),
    [visibleSources],
  );

  const initialSource = resolveInitialSource(visibleSources, defaultSource);

  const [searchParams, setSearchParams] = useState<string>("");
  const [submittedQuery, setSubmittedQuery] = useState<string>("");
  const [rawQuery, setRawQuery] = useState<string>("");
  const [searchRequest, setSearchRequest] = useState<number>(0);
  const [source, setSource] = useState<Source>(initialSource);
  const resultSource = useCell(searchAtoms.resultSource);
  const fetchSourceRef = useRef<Source | null>(null);
  const [lastDefaultSource, setLastDefaultSource] = useState<string>(defaultSource);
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
    setSource(resolveInitialSource(visibleSources, defaultSource));
    setSubmittedQuery("");
    setRawQuery("");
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
      setRawQuery(query);
      setSearchRequest((request) => request + 1);
      setMaxPage(Number.POSITIVE_INFINITY);
      setCrossSearchQuery(null);
    }
  }, [
    crossSearchQuery,
    setSearchParams,
    setSubmittedQuery,
    setRawQuery,
    setSearchRequest,
    setMaxPage,
  ]);

  useEffect(() => {
    setMagnets({});
    setLoadingMagnet({});
  }, [setMagnets, setLoadingMagnet]);

  const { rutrackerAuth, nekobtAuth, eraiAuth } = useSearchSessions(source);

  useEffect(() => {
    if (!visibleSources.includes(source) && visibleSources.length > 0) {
      const next = visibleSources.find(isSearchSource);

      if (next) {
        setSource(next);
        setNyaaPage(1);
      }
    }
  }, [visibleSources, source]);

  const isPagedSource = isPagedSearchSource(source);
  const serverSideSort = serverSideSortSource(source);

  return {
    searchResultsPerPage,
    searchSymSpellEnabled,
    sourceOptions,
    searchParams,
    setSearchParams,
    submittedQuery,
    setSubmittedQuery,
    rawQuery,
    setRawQuery,
    searchRequest,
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
    maxPage,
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
    serverSideSort,
    searchProxyUrls,
    fetchSourceRef,
  };
}
