import type { UseQueryResult } from "@tanstack/react-query";
import type { MangaSource } from "@/api/manga.api";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { MangaSourceEntry } from "@/types/manga/source";
import { MangaCatalogSortBar } from "@/routes/components/manga/catalog/sort.catalog";
import { MangaCatalogToolbar } from "@/routes/components/manga/catalog/toolbar.catalog";
import { MangaState } from "@/routes/components/manga/state.manga";
import type {
  MangaCatalogCaps,
  MangaCatalogFilters,
  MangaCatalogPage,
} from "@/types/manga/catalog";

function CatalogControls({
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
  enabled: MangaSourceEntry[];
  capabilities: UseQueryResult<MangaCatalogCaps, Error>;
  choose: (id: MangaSource) => void;
  handleSetFiltersOpen: () => void;
  source: MangaSourceEntry | undefined;
  t: ReturnType<typeof useI18n>["t"];
  filters: MangaCatalogFilters;
  browse: UseQueryResult<MangaCatalogPage, Error>;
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

export default CatalogControls;
