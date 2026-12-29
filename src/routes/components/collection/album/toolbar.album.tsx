import type { ChangeEvent } from "react";
import { useCallback, useMemo } from "react";

import {
  CARD_KINDS,
  CARD_RARITIES,
  CARD_SORTS,
  CARD_VARIANTS,
  COLLECTION_SORTS,
  getCardKindLabel,
  getCardRarityLabel,
  getCardVariantLabel,
  getCardsSortLabel,
  getCollectionSortLabel,
} from "@/config/cards/labels.config";
import { useI18n } from "@/hooks/i18n.hook";
import { usePagedRow } from "@/hooks/paged.row.hook";
import { isCardKind, isCardRarity, isCardVariant } from "@/lib/cards/guards.utils";
import type { CardKind, CardRarity, CardVariant } from "@/types/api/cards";
import type { SearchSuggestion } from "@/types/search/search";
import type { CardsAlbumMode, CardsSortDir } from "@/types/store/cards";

import AlbumControls from "@/routes/components/collection/album/controls.album";
import AlbumSearch from "@/routes/components/collection/album/search.album";

function albumFilterOptions(t: ReturnType<typeof useI18n>["t"]) {
  const kindOptions: { value: "all" | CardKind; label: string }[] = [
    { value: "all", label: t("collection.filters.all") },
    ...CARD_KINDS.map((value) => ({ value, label: t(getCardKindLabel(value)) })),
  ];
  const rarityOptions: { value: "all" | CardRarity; label: string }[] = [
    { value: "all", label: t("collection.filters.all") },
    ...CARD_RARITIES.map((value) => ({ value, label: t(getCardRarityLabel(value)) })),
  ];
  const variantOptions: { value: "all" | CardVariant; label: string }[] = [
    { value: "all", label: t("collection.filters.all") },
    ...CARD_VARIANTS.filter((value) => value !== "normal").map((value) => ({
      value,
      label: t(getCardVariantLabel(value)),
    })),
  ];

  return { kindOptions, rarityOptions, variantOptions };
}

function AlbumToolbar({
  mode,
  view,
  kind,
  rarity,
  variant,
  sort,
  sortDir,
  infinite,
  search,
  suggestions,
  onKind,
  onRarity,
  onVariant,
  onSort,
  onSortDir,
  onReset,
  onView,
  onInfinite,
  onSearch,
}: {
  mode: CardsAlbumMode;
  view: "grid" | "binder";
  infinite: boolean;
  kind: CardKind | null;
  rarity: CardRarity | null;
  variant: CardVariant | null;
  sort: string;
  sortDir: CardsSortDir;
  search: string;
  suggestions: readonly string[];
  onKind: (kind: CardKind | null) => void;
  onRarity: (rarity: CardRarity | null) => void;
  onVariant: (variant: CardVariant | null) => void;
  onSort: (sort: string) => void;
  onSortDir: (dir: CardsSortDir) => void;
  onReset: () => void;
  onView: (view: "grid" | "binder") => void;
  onInfinite: (infinite: boolean) => void;
  onSearch: (value: string) => void;
}) {
  const { t } = useI18n();
  const showCardFilters = mode === "all";
  const nextSortDir: CardsSortDir = sortDir === "asc" ? "desc" : "asc";
  const nextView = view === "grid" ? "binder" : "grid";
  const nextViewLabel = t(nextView === "grid" ? "collection.grid.view" : "collection.binder");
  const { kindOptions, rarityOptions, variantOptions } = albumFilterOptions(t);
  const sortOptions: { value: string; label: string }[] =
    mode === "collections"
      ? COLLECTION_SORTS.map((value) => ({ value, label: t(getCollectionSortLabel(value)) }))
      : CARD_SORTS.map((value) => ({ value, label: t(getCardsSortLabel(value)) }));
  const activeSortIndex = sortOptions.findIndex((option) => option.value === sort);
  const {
    rowRef: sortRowRef,
    start,
    end,
    stepPage,
  } = usePagedRow(sortOptions.length, Math.max(0, activeSortIndex));
  const titleSuggestions = useMemo<SearchSuggestion[]>(
    () =>
      suggestions.map((value, index) => ({
        kind: "local",
        score: suggestions.length - index,
        value,
      })),
    [suggestions],
  );
  const handleSearch = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((event) => onSearch(event.target.value), [onSearch]);
  const handleView = useCallback<() => void>(() => onView(nextView), [onView, nextView]);
  const handleStepPage = useCallback<() => void>(() => stepPage(-1), [stepPage]);
  const handleClick = useCallback<() => void>(() => stepPage(1), [stepPage]);
  const handleKindChange = useCallback<(value: "all" | CardKind) => void>(
    (value) => {
      if (value === "all") onKind(null);
      else if (isCardKind(value)) onKind(value);
    },
    [onKind],
  );
  const handleRarityChange = useCallback<(value: "all" | CardRarity) => void>(
    (value) => {
      if (value === "all") onRarity(null);
      else if (isCardRarity(value)) onRarity(value);
    },
    [onRarity],
  );
  const handleVariantChange = useCallback<(value: "all" | CardVariant) => void>(
    (value) => {
      if (value === "all") onVariant(null);
      else if (isCardVariant(value)) onVariant(value);
    },
    [onVariant],
  );

  return (
    <div className="flex shrink-0 flex-col gap-1">
      <AlbumSearch
        showCardFilters={showCardFilters}
        search={search}
        t={t}
        titleSuggestions={titleSuggestions}
        handleSearch={handleSearch}
        onSearch={onSearch}
        nextViewLabel={nextViewLabel}
        handleView={handleView}
        nextView={nextView}
      />
      <AlbumControls
        t={t}
        handleStepPage={handleStepPage}
        sortRowRef={sortRowRef}
        sortOptions={sortOptions}
        start={start}
        end={end}
        sort={sort}
        onSortDir={onSortDir}
        nextSortDir={nextSortDir}
        onSort={onSort}
        sortDir={sortDir}
        handleClick={handleClick}
        showCardFilters={showCardFilters}
        kind={kind}
        kindOptions={kindOptions}
        handleKindChange={handleKindChange}
        rarity={rarity}
        rarityOptions={rarityOptions}
        handleRarityChange={handleRarityChange}
        variant={variant}
        variantOptions={variantOptions}
        handleVariantChange={handleVariantChange}
        onReset={onReset}
        view={view}
        infinite={infinite}
        onInfinite={onInfinite}
      />
    </div>
  );
}

export default AlbumToolbar;
