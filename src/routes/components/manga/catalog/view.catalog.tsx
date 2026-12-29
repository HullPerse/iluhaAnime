import { useCell } from "@hullperse/hp_utils/react";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { fetchMangaCatalog, getMangaSources, mangaSources, mangaSourcesKey } from "@/api/manga.api";
import type { MangaSource } from "@/api/manga.api";
import { useI18n } from "@/hooks/i18n.hook";
import { useCatalogPrefetch } from "@/hooks/manga/catalog.prefetch.hook";
import { formatErrorDetail, showErrorOnce, showWarning } from "@/lib/core/ui/notification.utils";
import { catalogBrowseQuery, catalogFiltersQuery } from "@/lib/manga/catalog.browse.utils";
import { sourceShowsNsfw, sourceShowsRx } from "@/lib/manga/nsfw.utils";
import type { MangaSourceNsfw } from "@/types/manga/source";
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
import CatalogControls from "@/routes/components/manga/catalog/controls.catalog";
import CatalogContent from "@/routes/components/manga/catalog/content.catalog";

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
      <CatalogControls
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
      <CatalogContent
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
