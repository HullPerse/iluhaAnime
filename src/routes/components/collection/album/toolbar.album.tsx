import type { ChangeEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  BookOpen,
  LayoutGrid,
  RotateCcw,
  SortAsc,
  SortDesc,
} from "lucide-react";
import { useCallback, useMemo } from "react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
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

import AlbumMenu from "@/routes/components/collection/album/menu.album";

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
  const sortOptions =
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
  const handleChange = useCallback<(value: "all" | CardKind) => void>(
    (value) => {
      if (value === "all") onKind(null);
      else if (isCardKind(value)) onKind(value);
    },
    [onKind],
  );
  const handleSelectChange = useCallback<(value: "all" | CardRarity) => void>(
    (value) => {
      if (value === "all") onRarity(null);
      else if (isCardRarity(value)) onRarity(value);
    },
    [onRarity],
  );

  return (
    <div className="flex shrink-0 flex-col gap-1">
      <renderParts.part1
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
      <renderParts.part2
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
        handleChange={handleChange}
        rarity={rarity}
        rarityOptions={rarityOptions}
        handleSelectChange={handleSelectChange}
        variant={variant}
        variantOptions={variantOptions}
        onVariant={onVariant}
        onReset={onReset}
        view={view}
        infinite={infinite}
        onInfinite={onInfinite}
      />
    </div>
  );
}

export default AlbumToolbar;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  showCardFilters,
  search,
  t,
  titleSuggestions,
  handleSearch,
  onSearch,
  nextViewLabel,
  handleView,
  nextView,
}: {
  showCardFilters: boolean;
  search: string;
  t: ReturnType<typeof useI18n>["t"];
  titleSuggestions: import("@/types/search/search").SearchSuggestion[];
  handleSearch: (event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  onSearch: (value: string) => void;
  nextViewLabel: string;
  handleView: () => void;
  nextView: "binder" | "grid";
}) {
  return (
    showCardFilters && (
      <div className="ui-toolbar ui-panel flex w-full flex-row">
        <InlineAutoInput
          data-main-search
          value={search}
          placeholder={t("collection.search.placeholder")}
          className="h-9 font-bold"
          suggestions={titleSuggestions}
          onChange={handleSearch}
          onSelectSuggestion={onSearch}
        />
        <span className="ui-toolbar-separator" aria-hidden />
        <Button
          className="h-7 gap-1 px-2 text-xs"
          title={nextViewLabel}
          aria-label={nextViewLabel}
          onClick={handleView}
        >
          {nextView === "grid" ? (
            <LayoutGrid className="size-4" aria-hidden />
          ) : (
            <BookOpen className="size-4" aria-hidden />
          )}
          {nextViewLabel}
        </Button>
      </div>
    )
  );
}

function renderPart2({
  t,
  handleStepPage,
  sortRowRef,
  sortOptions,
  start,
  end,
  sort,
  onSortDir,
  nextSortDir,
  onSort,
  sortDir,
  handleClick,
  showCardFilters,
  kind,
  kindOptions,
  handleChange,
  rarity,
  rarityOptions,
  handleSelectChange,
  variant,
  variantOptions,
  onVariant,
  onReset,
  view,
  infinite,
  onInfinite,
}: {
  t: ReturnType<typeof useI18n>["t"];
  handleStepPage: () => void;
  sortRowRef: React.RefCallback<HTMLDivElement>;
  sortOptions:
    | {
        value: "completion" | "kind" | "owned" | "rarity" | "recent" | "title" | "value";
        label: string;
      }[]
    | { value: "kind" | "rarity" | "recent" | "title" | "value" | "variant"; label: string }[];
  start: number;
  end: number;
  sort: string;
  onSortDir: (dir: import("@/types/store/cards").CardsSortDir) => void;
  nextSortDir: import("@/types/store/cards").CardsSortDir;
  onSort: (sort: string) => void;
  sortDir: import("@/types/store/cards").CardsSortDir;
  handleClick: () => void;
  showCardFilters: boolean;
  kind: import("@/types/api/cards").CardKind | null;
  kindOptions: { value: "all" | import("@/types/api/cards").CardKind; label: string }[];
  handleChange: (value: "all" | import("@/types/api/cards").CardKind) => void;
  rarity: import("@/types/api/cards").CardRarity | null;
  rarityOptions: { value: "all" | import("@/types/api/cards").CardRarity; label: string }[];
  handleSelectChange: (value: "all" | import("@/types/api/cards").CardRarity) => void;
  variant: import("@/types/api/cards").CardVariant | null;
  variantOptions: { value: "all" | import("@/types/api/cards").CardVariant; label: string }[];
  onVariant: (variant: import("@/types/api/cards").CardVariant | null) => void;
  onReset: () => void;
  view: "binder" | "grid";
  infinite: boolean;
  onInfinite: (infinite: boolean) => void;
}) {
  return (
    <section className="windows95-border bg-field flex shrink-0 flex-row items-center gap-2 px-1 py-0.5">
      <div
        className="flex min-w-0 flex-1 items-center gap-1"
        aria-label={t("collection.filters.sort")}
      >
        <Button
          size="icon"
          className="h-6 w-6 shrink-0"
          hint={t("common.previous")}
          onClick={handleStepPage}
        >
          <ChevronLeft className="size-3.5" />
        </Button>
        <div ref={sortRowRef} className="flex min-w-0 flex-1 gap-1 overflow-hidden">
          {sortOptions.slice(start, end).map((option) => {
            const active = option.value === sort;

            return (
              <Button
                key={option.value}
                variant={active ? "outline" : "default"}
                className="h-6 w-33 shrink-0 px-1"
                aria-current={active ? true : undefined}
                onClick={() => {
                  if (active) onSortDir(nextSortDir);
                  else onSort(option.value);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {active &&
                  (sortDir === "desc" ? (
                    <SortDesc className="size-3 shrink-0" />
                  ) : (
                    <SortAsc className="size-3 shrink-0" />
                  ))}
              </Button>
            );
          })}
        </div>
        <Button
          size="icon"
          className="h-6 w-6 shrink-0"
          hint={t("common.next")}
          onClick={handleClick}
        >
          <ChevronRight className="size-3.5" />
        </Button>
      </div>
      <span className="bg-muted ml-auto h-5 w-px" />
      <div className="flex flex-row items-center gap-1">
        {showCardFilters && (
          <>
            <Select
              className="w-24"
              label={t("collection.filters.kind")}
              value={kind ?? "all"}
              options={kindOptions}
              onChange={handleChange}
            />
            <Select
              className="w-28"
              label={t("collection.filters.rarity")}
              value={rarity ?? "all"}
              options={rarityOptions}
              onChange={handleSelectChange}
            />
            <Select
              className="w-32"
              label={t("collection.filters.variant")}
              value={variant ?? "all"}
              options={variantOptions}
              onChange={(value) => {
                if (value === "all") onVariant(null);
                else if (isCardVariant(value)) onVariant(value);
              }}
            />
            <Button
              size="icon"
              className="h-6 w-6"
              hint={t("collection.filters.reset")}
              onClick={onReset}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </>
        )}
        <AlbumMenu view={view} infinite={infinite} onInfinite={onInfinite} />
      </div>
    </section>
  );
}
