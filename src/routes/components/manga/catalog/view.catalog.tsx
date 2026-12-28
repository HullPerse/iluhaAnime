import { useCell } from "@hullperse/hp_utils/react";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";

import { fetchMangaCatalog, getMangaSources, mangaSources, mangaSourcesKey } from "@/api/manga.api";
import type { MangaSource } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useCatalogPrefetch } from "@/hooks/manga/catalog.prefetch.hook";
import { formatErrorDetail, showErrorOnce, showWarning } from "@/lib/core/ui/notification.utils";
import { catalogBrowseQuery, catalogFiltersQuery } from "@/lib/manga/catalog.browse.utils";
import { sourceShowsNsfw, sourceShowsRx } from "@/lib/manga/nsfw.utils";
import type { MangaSourceNsfw } from "@/types/manga/source";
import { MangaFiltersModal } from "@/routes/components/manga/catalog/filters.catalog";
import { MangaCatalogResults } from "@/routes/components/manga/catalog/results.catalog";
import { MangaCatalogSortBar } from "@/routes/components/manga/catalog/sort.catalog";
import { MangaCatalogStates } from "@/routes/components/manga/catalog/states.catalog";
import { MangaCatalogToolbar } from "@/routes/components/manga/catalog/toolbar.catalog";
import { MangaState } from "@/routes/components/manga/state.manga";
import {
  applyMangaFilters,
  mangaCatalogFilters,
  mangaCatalogPage,
  mangaCatalogQuery,
  mangaCatalogSource,
  mangaDetail,
  openMangaCatalogLink,
  pendingCatalogLink,
  selectMangaSource,
} from "@/store/manga.store";
import { settingsAtoms } from "@/store/settings.store";
import type { MangaCatalogFilters } from "@/types/manga/catalog";

function enabledCatalogSources(settings: { id: MangaSource; enabled: boolean }[] | undefined) {
  return mangaSources.filter(
    (item) => item.catalog && settings?.some((row) => row.id === item.id && row.enabled),
  );
}

function catalogVisibility(
  source: MangaSource | undefined,
  nsfw: MangaSourceNsfw,
  showRx: MangaSourceNsfw,
) {
  if (!source) return { nsfw: false, rx: false };

  return { nsfw: sourceShowsNsfw(nsfw, source), rx: sourceShowsRx(showRx, nsfw, source) };
}

function MangaCatalog() {
  const { t } = useI18n();
  const selectedSource = useCell(mangaCatalogSource);
  const query = useCell(mangaCatalogQuery);
  const page = useCell(mangaCatalogPage);
  const filters = useCell(mangaCatalogFilters);
  const pendingLink = useCell(pendingCatalogLink);
  const [filtersOpen, setFiltersOpen] = useState<boolean>(false);
  const [randomPending, setRandomPending] = useState<boolean>(false);
  const nsfw = useCell(settingsAtoms.mangaSourceNsfw);
  const showRx = useCell(settingsAtoms.mangaSourceShowRx);
  const settings = useQuery({ queryKey: mangaSourcesKey, queryFn: getMangaSources });
  const enabled = enabledCatalogSources(settings.data);
  const source = enabled.find((item) => item.id === selectedSource);
  const firstId = enabled[0]?.id;
  const requested = source?.id ?? "mangalib";
  const visibility = catalogVisibility(source?.id, nsfw, showRx);
  const ready = source !== undefined && pendingLink === null;
  const capabilities = useQuery({
    ...catalogFiltersQuery(requested, visibility.nsfw, visibility.rx),
    enabled: ready,
  });
  const browse = useQuery({
    ...catalogBrowseQuery(requested, query, page, filters, visibility.nsfw, visibility.rx),
    enabled: ready,
  });
  const canPrefetch = ready && browse.isSuccess && !browse.isFetching && browse.data.hasNext;
  useCatalogPrefetch(
    { source: requested, query, page, filters },
    visibility.nsfw,
    visibility.rx,
    canPrefetch,
  );

  useEffect(() => {
    if (pendingLink) {
      if (!settings.data) return;
      setFiltersOpen(false);

      const condition = enabledCatalogSources(settings.data).some(
        (entry) => entry.id === pendingLink.source,
      );

      if (condition) {
        openMangaCatalogLink(pendingLink);
      } else {
        pendingCatalogLink.set(null);
        showWarning(t("manga.catalog.linkSourceDisabled"));
      }

      return;
    }

    if (!source && firstId) {
      selectMangaSource(firstId);
      setFiltersOpen(false);
    }
  }, [firstId, pendingLink, settings.data, source, t]);

  const choose = (id: MangaSource) => {
    selectMangaSource(id);
    setFiltersOpen(false);
  };

  const randomize = useCallback<(nextFilters: MangaCatalogFilters) => void>(
    (nextFilters: MangaCatalogFilters) => {
      const current = source;

      if (!current) return;
      setRandomPending(true);
      (async () => {
        try {
          const [page, error] = await attempt(
            fetchMangaCatalog(current.id, "", 1, { ...nextFilters, sortBy: "random_order" }),
          );

          if (error) {
            reportBackgroundError("manga.catalog.random", error);
            showErrorOnce(
              "manga-catalog-random",
              t("manga.catalog.failed"),
              formatErrorDetail(error),
            );

            return;
          }

          const hit = page.items[Math.floor(Math.random() * page.items.length)];

          if (hit) mangaDetail.set({ source: current.id, id: hit.id, title: hit.title });
        } finally {
          setRandomPending(false);
        }
      })();
    },
    [source, setRandomPending, t],
  );

  const handleSetFiltersOpen = useCallback<() => void>(
    () => setFiltersOpen(true),
    [setFiltersOpen],
  );
  const handleChange = useCallback<(sortBy: string, sortType: "desc" | "asc") => void>(
    (sortBy, sortType) => {
      applyMangaFilters({ ...filters, sortBy, sortType });
    },
    [filters],
  );
  const handleRandomize = useCallback<() => void>(() => randomize(filters), [randomize, filters]);
  const handleClose = useCallback<() => void>(() => setFiltersOpen(false), [setFiltersOpen]);

  return (
    <div className="flex h-full w-full flex-col gap-1">
      <renderParts.part1
        enabled={enabled}
        capabilities={capabilities}
        choose={choose}
        handleSetFiltersOpen={handleSetFiltersOpen}
        source={source}
        t={t}
        filters={filters}
        browse={browse}
        randomPending={randomPending}
        handleChange={handleChange}
        handleRandomize={handleRandomize}
      />
      <renderParts.part2
        settings={settings}
        enabled={enabled}
        source={source}
        ready={ready}
        page={page}
        browse={browse}
        capabilities={capabilities}
        filtersOpen={filtersOpen}
        filters={filters}
        randomPending={randomPending}
        setFiltersOpen={setFiltersOpen}
        randomize={randomize}
        handleClose={handleClose}
      />
    </div>
  );
}

export default MangaCatalog;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  enabled,
  capabilities,
  choose,
  handleSetFiltersOpen,
  source,
  t,
  filters,
  browse,
  randomPending,
  handleChange,
  handleRandomize,
}: {
  enabled: import("@/types/manga/source").MangaSourceEntry[];
  capabilities: import("../../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    {
      source:
        | "asurascans"
        | "asurascansmy"
        | "mangadex"
        | "mangalib"
        | "mangapill"
        | "ranobelib"
        | "readmanga"
        | "selfmanga"
        | "wamanga";
      supportsEmptyQuery: boolean;
      supportsRandom: boolean;
      sorts: { id: string; label: string }[];
      sortTypes: { id: string; label: string }[];
      filters: {
        key: string;
        label: string;
        kind: "boolean" | "multi" | "range" | "select";
        options: { id: string; label: string }[];
      }[];
    },
    Error
  >;
  choose: (id: import("@/types/manga/source").MangaSource) => void;
  handleSetFiltersOpen: () => void;
  source: import("@/types/manga/source").MangaSourceEntry | undefined;
  t: ReturnType<typeof useI18n>["t"];
  filters: {
    sortBy?: string | undefined;
    sortType?: "asc" | "desc" | undefined;
    types?: string[] | undefined;
    statuses?: string[] | undefined;
    scanlateStatus?: string[] | undefined;
    genres?: string[] | undefined;
    genresExclude?: string[] | undefined;
    tags?: string[] | undefined;
    tagsExclude?: string[] | undefined;
    demographics?: string[] | undefined;
    contentRatings?: string[] | undefined;
    translatedLanguages?: string[] | undefined;
    countries?: string[] | undefined;
    formats?: string[] | undefined;
    yearMin?: number | undefined;
    yearMax?: number | undefined;
    chaptersMin?: number | undefined;
    chaptersMax?: number | undefined;
    ratingMin?: number | undefined;
    ratingMax?: number | undefined;
  };
  browse: import("../../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    {
      items: {
        id: string;
        title: string;
        cover: string | null;
        status?: string | null | undefined;
        chapters?: number | null | undefined;
        suggestive: boolean;
        rating: string;
        aliases: string[];
        externalIds: { anilist: number | null; mal: number | null };
        webUrl?: string | null | undefined;
      }[];
      hasNext: boolean;
    },
    Error
  >;
  randomPending: boolean;
  handleChange: (sortBy: string, sortType: "asc" | "desc") => void;
  handleRandomize: () => void;
}) {
  return (
    <>
      <MangaCatalogToolbar
        sources={enabled}
        capabilities={capabilities.data}
        onSourceChange={choose}
        onFiltersOpen={handleSetFiltersOpen}
      />
      {source && capabilities.isError && (
        <MangaState kind="error">
          {t("manga.catalog.filtersFailed")}
          <Button loading={capabilities.isFetching} onClick={() => capabilities.refetch()}>
            {t("manga.search.retry")}
          </Button>
        </MangaState>
      )}
      {capabilities.data && (
        <MangaCatalogSortBar
          capabilities={capabilities.data}
          sortBy={filters.sortBy ?? ""}
          sortType={filters.sortType ?? "desc"}
          isFetching={browse.isFetching}
          randomPending={randomPending}
          randomEnabled={capabilities.data.supportsRandom}
          onChange={handleChange}
          onRandom={handleRandomize}
          onRefetch={() => browse.refetch()}
        />
      )}
    </>
  );
}

function renderPart2({
  settings,
  enabled,
  source,
  ready,
  page,
  browse,
  capabilities,
  filtersOpen,
  filters,
  randomPending,
  setFiltersOpen,
  randomize,
  handleClose,
}: {
  settings: import("../../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    {
      id:
        | "asurascans"
        | "asurascansmy"
        | "mangadex"
        | "mangalib"
        | "mangapill"
        | "ranobelib"
        | "readmanga"
        | "selfmanga"
        | "wamanga";
      enabled: boolean;
    }[],
    Error
  >;
  enabled: import("@/types/manga/source").MangaSourceEntry[];
  source: import("@/types/manga/source").MangaSourceEntry | undefined;
  ready: boolean;
  page: number;
  browse: import("../../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    {
      items: {
        id: string;
        title: string;
        cover: string | null;
        status?: string | null | undefined;
        chapters?: number | null | undefined;
        suggestive: boolean;
        rating: string;
        aliases: string[];
        externalIds: { anilist: number | null; mal: number | null };
        webUrl?: string | null | undefined;
      }[];
      hasNext: boolean;
    },
    Error
  >;
  capabilities: import("../../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    {
      source:
        | "asurascans"
        | "asurascansmy"
        | "mangadex"
        | "mangalib"
        | "mangapill"
        | "ranobelib"
        | "readmanga"
        | "selfmanga"
        | "wamanga";
      supportsEmptyQuery: boolean;
      supportsRandom: boolean;
      sorts: { id: string; label: string }[];
      sortTypes: { id: string; label: string }[];
      filters: {
        key: string;
        label: string;
        kind: "boolean" | "multi" | "range" | "select";
        options: { id: string; label: string }[];
      }[];
    },
    Error
  >;
  filtersOpen: boolean;
  filters: {
    sortBy?: string | undefined;
    sortType?: "asc" | "desc" | undefined;
    types?: string[] | undefined;
    statuses?: string[] | undefined;
    scanlateStatus?: string[] | undefined;
    genres?: string[] | undefined;
    genresExclude?: string[] | undefined;
    tags?: string[] | undefined;
    tagsExclude?: string[] | undefined;
    demographics?: string[] | undefined;
    contentRatings?: string[] | undefined;
    translatedLanguages?: string[] | undefined;
    countries?: string[] | undefined;
    formats?: string[] | undefined;
    yearMin?: number | undefined;
    yearMax?: number | undefined;
    chaptersMin?: number | undefined;
    chaptersMax?: number | undefined;
    ratingMin?: number | undefined;
    ratingMax?: number | undefined;
  };
  randomPending: boolean;
  setFiltersOpen: React.Dispatch<React.SetStateAction<boolean>>;
  randomize: (nextFilters: {
    sortBy?: string | undefined;
    sortType?: "asc" | "desc" | undefined;
    types?: string[] | undefined;
    statuses?: string[] | undefined;
    scanlateStatus?: string[] | undefined;
    genres?: string[] | undefined;
    genresExclude?: string[] | undefined;
    tags?: string[] | undefined;
    tagsExclude?: string[] | undefined;
    demographics?: string[] | undefined;
    contentRatings?: string[] | undefined;
    translatedLanguages?: string[] | undefined;
    countries?: string[] | undefined;
    formats?: string[] | undefined;
    yearMin?: number | undefined;
    yearMax?: number | undefined;
    chaptersMin?: number | undefined;
    chaptersMax?: number | undefined;
    ratingMin?: number | undefined;
    ratingMax?: number | undefined;
  }) => void;
  handleClose: () => void;
}) {
  return (
    <>
      <MangaCatalogStates
        pending={settings.isPending}
        failed={settings.isError}
        enabledCount={enabled.length}
        hasSource={source !== undefined}
        onRetry={() => settings.refetch()}
      />
      {ready && source && (
        <MangaCatalogResults
          name={source.name}
          source={source.id}
          page={page}
          data={browse.data}
          isPending={browse.isPending}
          error={browse.error}
          onRetry={() => browse.refetch()}
        />
      )}
      {source && capabilities.data && filtersOpen && (
        <MangaFiltersModal
          capabilities={capabilities.data}
          value={filters}
          randomPending={randomPending}
          onApply={applyMangaFilters}
          onRandom={(next) => {
            setFiltersOpen(false);
            randomize(next);
          }}
          onClose={handleClose}
        />
      )}
    </>
  );
}
