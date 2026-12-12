import { useCell } from "@hullperse/hp_utils/react";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { fetchMangaCatalog, getMangaSources, mangaSources, mangaSourcesKey } from "@/api/manga.api";
import type { MangaSource } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { formatErrorDetail, showErrorOnce } from "@/lib/core/ui/notification.utils";
import { catalogBrowseQuery, catalogFiltersQuery } from "@/lib/manga/catalogBrowse.utils";
import { sourceShowsNsfw, sourceShowsRx } from "@/lib/manga/nsfw.utils";
import type { MangaSourceNsfw } from "@/lib/manga/nsfw.utils";
import { MangaCatalogFiltersModal } from "@/routes/components/manga/catalog/filters.catalog";
import { MangaCatalogResults } from "@/routes/components/manga/catalog/results.catalog";
import { MangaCatalogSortBar } from "@/routes/components/manga/catalog/sort.catalog";
import { MangaCatalogStates } from "@/routes/components/manga/catalog/states.catalog";
import { MangaCatalogToolbar } from "@/routes/components/manga/catalog/toolbar.catalog";
import { MangaState } from "@/routes/components/manga/state.manga";
import {
  mangaCatalogDraft,
  mangaCatalogFilters,
  mangaCatalogPage,
  mangaCatalogQuery,
  mangaCatalogSource,
  mangaDetail,
} from "@/store/manga.store";
import { settingsAtoms } from "@/store/settings.store";
import type { MangaCatalogFilters } from "@/types/manga/catalog";

function enabledCatalogSources(settings: { id: MangaSource; enabled: boolean }[] | undefined) {
  return mangaSources.filter(
    (item) => item.catalog && settings?.some((row) => row.id === item.id && row.enabled)
  );
}

function resetCatalogSource(id: MangaSource) {
  mangaCatalogDraft.set("");
  mangaCatalogQuery.set("");
  mangaCatalogFilters.set({});
  mangaCatalogPage.set(1);
  mangaCatalogSource.set(id);
}

function catalogVisibility(
  source: MangaSource | undefined,
  nsfw: MangaSourceNsfw,
  showRx: MangaSourceNsfw
) {
  if (!source) return { nsfw: false, rx: false };

  return { nsfw: sourceShowsNsfw(nsfw, source), rx: sourceShowsRx(showRx, nsfw, source) };
}

export default function MangaCatalog() {
  const { t } = useI18n();
  const selectedSource = useCell(mangaCatalogSource);
  const query = useCell(mangaCatalogQuery);
  const page = useCell(mangaCatalogPage);
  const filters = useCell(mangaCatalogFilters);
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
  const capabilities = useQuery({
    ...catalogFiltersQuery(requested, visibility.nsfw, visibility.rx),
    enabled: source !== undefined,
  });
  const browse = useQuery({
    ...catalogBrowseQuery(requested, query, page, filters, visibility.nsfw, visibility.rx),
    enabled: source !== undefined,
  });

  useEffect(() => {
    if (!source && firstId) {
      resetCatalogSource(firstId);
      setFiltersOpen(false);
    }
  }, [firstId, source]);

  const choose = (id: MangaSource) => {
    if (!enabled.some((item) => item.id === id)) return;

    resetCatalogSource(id);
    setFiltersOpen(false);
  };

  const randomize = (nextFilters: MangaCatalogFilters) => {
    const current = source;

    if (!current) return;
    setRandomPending(true);
    (async () => {
      try {
        const [page, error] = await attempt(
          fetchMangaCatalog(current.id, "", 1, { ...nextFilters, sortBy: "random_order" })
        );

        if (error) {
          reportBackgroundError("manga.catalog.random", error);
          showErrorOnce(
            "manga-catalog-random",
            t("manga.catalog.failed"),
            formatErrorDetail(error)
          );

          return;
        }

        const hit = page.items[Math.floor(Math.random() * page.items.length)];

        if (hit) mangaDetail.set({ source: current.id, id: hit.id, title: hit.title });
      } finally {
        setRandomPending(false);
      }
    })();
  };

  return (
    <div className="flex h-full w-full flex-col gap-1">
      <MangaCatalogToolbar
        sources={enabled}
        capabilities={capabilities.data}
        onSourceChange={choose}
        onFiltersOpen={() => setFiltersOpen(true)}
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
          onChange={(sortBy, sortType) => {
            mangaCatalogFilters.set({ ...filters, sortBy, sortType });
            mangaCatalogPage.set(1);
          }}
          onRandom={() => randomize(filters)}
          onRefetch={() => browse.refetch()}
        />
      )}
      <MangaCatalogStates
        pending={settings.isPending}
        failed={settings.isError}
        enabledCount={enabled.length}
        hasSource={source !== undefined}
        onRetry={() => settings.refetch()}
      />
      {source && (browse.isPending || browse.error !== null || browse.data !== undefined) && (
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
        <MangaCatalogFiltersModal
          capabilities={capabilities.data}
          value={filters}
          randomPending={randomPending}
          onApply={(next) => {
            mangaCatalogFilters.set(next);
            mangaCatalogPage.set(1);
          }}
          onRandom={(next) => {
            setFiltersOpen(false);
            randomize(next);
          }}
          onClose={() => setFiltersOpen(false)}
        />
      )}
    </div>
  );
}
