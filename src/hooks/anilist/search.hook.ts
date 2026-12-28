import { useCell } from "@hullperse/hp_utils/react";
import { matchBy } from "@hullperse/hp_utils/match";
import type { PagedSearchRequest } from "@/types/anilist/search";
import { anilistMangaMode } from "@/store/anilist.manga.store";
import { useCallback, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import type { AnilistSearchParams } from "@/api/anilist.api";
import { seasonLabels } from "@/config/system/labels.config";
import { useAppInfiniteQuery, useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { searchFiltersToParams } from "@/lib/anilist/entries.utils";
import { defaultAniListFilters } from "@/lib/anilist/anilist.filters.utils";
import { toLocaleKey } from "@/lib/locale/key.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { addSearchQuery } from "@/store/search.store";
import { getSettingsSnapshot, settingsAtoms } from "@/store/settings.store";
import type { AniListFilters, AniMedia, AniUser, SearchMode } from "@/types/anilist/anilist";
import type { AniListSearchRequest } from "@/types/anilist/anilist.search";

const resolvePageParams = matchBy<AniListSearchRequest, [manga: boolean]>()("kind", {
  global: (request, manga): PagedSearchRequest | null => {
    const mediaType = manga ? "MANGA" : "ANIME";
    const configuredMaxPages = Math.max(1, settingsAtoms.anilistMaxPages.get());
    const params = { ...request.params, page: 1 };
    const maxPages = Math.max(1, request.params.maxPages ?? configuredMaxPages);
    delete params.maxPages;

    return { params: { ...params, mediaType }, maxPages };
  },
  season: (request): PagedSearchRequest | null => ({
    maxPages: Math.max(1, settingsAtoms.anilistMaxPages.get()),
    params: {
      adult: settingsAtoms.anilistAdultContent.get() ? null : false,
      mediaType: "ANIME",
      page: 1,
      perPage: settingsAtoms.anilistPageSize.get(),
      season: request.season,
      seasonYear: request.seasonYear,
    },
  }),
  studio: (): PagedSearchRequest | null => null,
  tag: (request, manga): PagedSearchRequest | null => ({
    maxPages: 3,
    params: {
      adult: null,
      mediaType: manga ? "MANGA" : "ANIME",
      page: 1,
      perPage: 20,
      tags: [request.tag],
    },
  }),
  genre: (request, manga): PagedSearchRequest | null => ({
    maxPages: 3,
    params: {
      adult: null,
      mediaType: manga ? "MANGA" : "ANIME",
      page: 1,
      perPage: 20,
      genres: [request.genre],
    },
  }),
});

function buildGlobalParams(query: string, filters: AniListFilters): AnilistSearchParams {
  const settings = getSettingsSnapshot();

  return searchFiltersToParams(
    filters,
    query.trim() || null,
    settings.anilistPageSize,
    settings.anilistMaxPages,
  );
}

export function useProfileRecs(user: AniUser | null, showRecs: boolean) {
  const manga = useCell(anilistMangaMode);
  const userId = user?.id ?? null;
  const query = useAppQuery("slow", {
    queryKey: [...queryKeys.profileRecommendations(userId), manga],
    queryFn: () => anilistApi.getProfRecs(userId ?? 0, manga ? "MANGA" : "ANIME"),
    enabled: showRecs && userId !== null,
  });

  return { recs: query.data ?? [], recsLoading: query.isLoading };
}

export function useAnilistSearch() {
  const manga = useCell(anilistMangaMode);
  const { t } = useI18n();
  const [searchTerms, setSearchTerms] = useState<string>("");
  const [global, setGlobal] = useState<boolean>(false);
  const [searchTag, setSearchTag] = useState<string | null>(null);
  const [searchMode, setSearchMode] = useState<SearchMode>(null);
  const [searchFilters, setSearchFilters] = useState<AniListFilters>(() =>
    defaultAniListFilters(settingsAtoms.anilistAdultContent.get()),
  );
  const [request, setRequest] = useState<AniListSearchRequest | null>(null);
  const isStudioRequest = request?.kind === "studio";
  const pageRequest = request === null ? null : resolvePageParams(request, manga);

  const pages = useAppInfiniteQuery("live", {
    queryKey: [...queryKeys.anilistSearchPages(request), manga],
    queryFn: ({ pageParam }) => {
      const requestPage = request === null ? null : resolvePageParams(request, manga);
      if (requestPage === null) throw new Error("AniList search request is missing");

      return anilistApi.filterPage({ ...requestPage.params, page: pageParam });
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages, lastPageParam) => {
      if (!pageRequest || allPages.length >= pageRequest.maxPages) return undefined;

      const perPage = pageRequest.params.perPage ?? 20;

      if (lastPage.media.length < perPage) return undefined;
      const loaded = allPages.reduce((count, page) => count + page.media.length, 0);

      if (loaded >= lastPage.total) return undefined;

      return lastPageParam + 1;
    },
    enabled: pageRequest !== null,
  });

  const studioQuery = useAppQuery("live", {
    queryKey: [...queryKeys.anilistSearch(request), manga],
    queryFn: () => {
      if (request?.kind !== "studio") throw new Error("AniList studio request is missing");

      return anilistApi.searchByStudio(request.studioId);
    },
    enabled: isStudioRequest,
  });

  const searchResults: AniMedia[] = isStudioRequest
    ? (studioQuery.data ?? [])
    : (pages.data?.pages.flatMap((page) => page.media) ?? []);

  const handleGlobal = useCallback<() => void>(() => {
    const terms = searchTerms.trim();

    if (terms) addSearchQuery(terms, "anilist");
    setGlobal(true);
    setSearchTag(null);
    setSearchMode(null);
    setRequest({ kind: "global", params: buildGlobalParams(searchTerms, searchFilters) });
  }, [searchTerms, searchFilters]);

  const beginRemoteSearch = useCallback<() => void>(() => {
    setGlobal(true);
    setSearchTerms("");
  }, []);

  const handleSeason = useCallback<(season: string, seasonYear: number | null) => void>(
    (season: string, seasonYear: number | null) => {
      beginRemoteSearch();
      setSearchTag(
        `${t(toLocaleKey(seasonLabels[season] ?? season))}${seasonYear ? ` ${seasonYear}` : ""}`,
      );
      setSearchMode("season");
      setRequest({ kind: "season", season, seasonYear });
    },
    [beginRemoteSearch, t],
  );

  const handleStudio = useCallback<(id: number, name: string) => void>(
    (id: number, name: string) => {
      beginRemoteSearch();
      setSearchTag(name);
      setSearchMode("studio");
      setRequest({ kind: "studio", studioId: id });
    },
    [beginRemoteSearch],
  );

  const handleTag = useCallback<(tag: string) => void>(
    (tag: string) => {
      beginRemoteSearch();
      setSearchTag(tag);
      setSearchMode("tag");
      setRequest({ kind: "tag", tag });
    },
    [beginRemoteSearch],
  );

  const handleGenre = useCallback<(genre: string) => void>(
    (genre: string) => {
      beginRemoteSearch();
      setSearchTag(genre);
      setSearchMode("genre");
      setRequest({ kind: "genre", genre });
    },
    [beginRemoteSearch],
  );

  const clearSearchState = useCallback<() => void>(() => {
    setSearchTerms("");
    setGlobal(false);
    setRequest(null);
    setSearchTag(null);
    setSearchMode(null);
  }, []);

  const handleClearSearch = useCallback<() => void>(() => {
    clearSearchState();
  }, [clearSearchState]);

  const handleReset = useCallback<() => void>(() => {
    clearSearchState();
    setSearchFilters(defaultAniListFilters(settingsAtoms.anilistAdultContent.get()));
  }, [clearSearchState]);

  const applyFilters = useCallback<(filters: AniListFilters) => void>(
    (filters: AniListFilters) => {
      setSearchFilters(filters);

      if (global && request?.kind === "global") {
        setRequest({
          kind: "global",
          params: buildGlobalParams(searchTerms, filters),
        });
      }
    },
    [global, request, searchTerms],
  );

  return {
    applyFilters,
    global,
    handleClearSearch,
    handleGenre,
    handleGlobal,
    handleReset,
    handleSeason,
    handleStudio,
    handleTag,
    loadingSearch: studioQuery.isFetching || pages.isFetching,
    loadingSearchMore: pages.isFetchingNextPage,
    fetchNextSearchPage: () => {
      ignore(pages.fetchNextPage());
    },
    hasNextSearchPage: pages.hasNextPage ?? false,
    searchFilters,
    searchMode,
    searchResults,
    searchTag,
    searchTerms,
    setSearchFilters,
    setSearchTerms,
  };
}
