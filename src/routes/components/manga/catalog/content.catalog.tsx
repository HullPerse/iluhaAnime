import type { UseQueryResult } from "@tanstack/react-query";
import { getMangaSources } from "@/api/manga.api";
import type { MangaSourceEntry } from "@/types/manga/source";
import { MangaFiltersModal } from "@/routes/components/manga/catalog/filters.catalog";
import { MangaCatalogResults } from "@/routes/components/manga/catalog/results.catalog";
import { MangaCatalogStates } from "@/routes/components/manga/catalog/states.catalog";
import { applyMangaFilters } from "@/store/manga.store";
import type {
  MangaCatalogCaps,
  MangaCatalogFilters,
  MangaCatalogPage,
} from "@/types/manga/catalog";

function CatalogContent({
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
  settings: UseQueryResult<Awaited<ReturnType<typeof getMangaSources>>, Error>;
  enabled: MangaSourceEntry[];
  source: MangaSourceEntry | undefined;
  ready: boolean;
  page: number;
  browse: UseQueryResult<MangaCatalogPage, Error>;
  capabilities: UseQueryResult<MangaCatalogCaps, Error>;
  filtersOpen: boolean;
  filters: MangaCatalogFilters;
  randomPending: boolean;
  setFiltersOpen: React.Dispatch<React.SetStateAction<boolean>>;
  randomize: (nextFilters: MangaCatalogFilters) => void;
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

export default CatalogContent;
