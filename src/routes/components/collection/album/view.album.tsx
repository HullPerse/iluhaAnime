import { useCell } from "@hullperse/hp_utils/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Pagination from "@/components/shared/pagination.component";
import { CARD_GRID_PAGE_SIZE, CARD_GRID_SEARCH_DEBOUNCE_MS } from "@/config/cards/grid.config";
import { cardImageUrls, suggestionTitles } from "@/lib/cards/album.utils";
import { isCardsCollectionSort, isCardsSort } from "@/lib/cards/guards.utils";
import { useBinderColumns } from "@/hooks/cards/binder.columns.hook";
import { useCardsImageProxy } from "@/hooks/cards/image.proxy.hook";
import { useAlbumImagePrefetch } from "@/hooks/cards/album.image.prefetch.hook";
import { useAlbumQueries } from "@/hooks/cards/album.queries.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useDebouncedValue } from "@/hooks/pacer.hook";
import { cancelRemoteImgQueue, setRemoteImageScope } from "@/hooks/remote.image.hook";
import {
  cardsAtoms,
  setCardsBinderPage,
  updateCardsSort,
  updateCardsSortDir,
  setCardsKind,
  setCardsRarity,
  setCardsSort,
  setCardsSortDir,
  setCardsVariant,
} from "@/store/cards.store";
import type { CardKind, CardRarity, CardVariant, CollectionItem } from "@/types/api/cards";
import type {
  CardsAlbumLayout,
  CardsAlbumMode,
  CardsCollectionSort,
  CardsSortDir,
} from "@/types/store/cards";

import AlbumBody from "@/routes/components/collection/album/body.album";
import AlbumToolbar from "@/routes/components/collection/album/toolbar.album";
import CardDetail from "@/routes/components/collection/card.detail.cards";
import CollectionPageCards from "@/routes/components/collection/collection.page.cards";

function activeSortState(
  mode: CardsAlbumMode,
  sort: string,
  sortDir: CardsSortDir,
  collectionSort: CardsCollectionSort,
  collectionSortDir: CardsSortDir,
) {
  if (mode === "all") return { sort, sortDir };

  return { sort: collectionSort, sortDir: collectionSortDir };
}

function applySort(mode: CardsAlbumMode, next: string) {
  if (mode === "all") {
    if (isCardsSort(next)) setCardsSort(next);

    return;
  }

  if (isCardsCollectionSort(next)) updateCardsSort(next);
}

function applySortDir(mode: CardsAlbumMode, next: CardsSortDir) {
  if (mode === "all") setCardsSortDir(next);
  else updateCardsSortDir(next);
}

function paginationVisible(
  mode: CardsAlbumMode,
  view: "grid" | "binder",
  infinite: boolean,
  total: number,
  hasData: boolean,
) {
  if (mode === "collections" || !hasData || total <= 0) return false;

  return view === "binder" || !infinite;
}

const handlePageChange: (next: number) => void = (next) => setCardsBinderPage(next - 1);

function AlbumCards() {
  const { t } = useI18n();
  const imageProxy = useCardsImageProxy();
  const [layout, setLayout] = useState<CardsAlbumLayout>("grid");
  const view = layout === "binder" ? "binder" : "grid";
  const infinite = layout === "gridInfinite";
  const [search, setSearch] = useState<string>("");
  const [query] = useDebouncedValue(search.trim(), { wait: CARD_GRID_SEARCH_DEBOUNCE_MS });
  const mode = useCell(cardsAtoms.albumMode);
  const [openCollection, setOpenCollection] = useState<{
    id: number;
    kind: "anime" | "manga";
  } | null>(null);
  const kind = useCell(cardsAtoms.kind);
  const rarity = useCell(cardsAtoms.rarity);
  const variant = useCell(cardsAtoms.variant);
  const sort = useCell(cardsAtoms.sort);
  const sortDir = useCell(cardsAtoms.sortDir);
  const collectionSort = useCell(cardsAtoms.collectionSort);
  const collectionSortDir = useCell(cardsAtoms.collectionSortDir);
  const page = useCell(cardsAtoms.binderPage) + 1;
  const [selected, setSelected] = useState<CollectionItem | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const previousMode = useRef<CardsAlbumMode>(mode);
  const binder = useBinderColumns(scrollRef);
  const pageSize = view === "binder" ? binder.columns * 3 : CARD_GRID_PAGE_SIZE;

  const queryKind = mode === "all" ? kind : null;
  const { collection, grid } = useAlbumQueries(
    mode,
    layout,
    { kind: queryKind, rarity, variant, sort, sortDir, query },
    page,
    pageSize,
  );
  const gridCards = useMemo<CollectionItem[]>(
    () => grid.data?.pages.flatMap((page) => page.items) ?? [],
    [grid.data],
  );
  const gridResetKey = `${queryKind ?? ""}:${rarity ?? ""}:${variant ?? ""}:${sort}:${sortDir}:${query}`;
  const gridTotal = grid.data?.pages[0]?.total ?? 0;
  const retryGrid = () => grid.refetch();
  const resetScroll = () => {
    if (scrollRef.current !== null) scrollRef.current.scrollTop = 0;
  };

  const resetFilters = () => {
    setCardsKind(null);
    setCardsRarity(null);
    setCardsVariant(null);
    setCardsSort("recent");
    resetScroll();
  };

  const changeView = (next: "grid" | "binder") => {
    setLayout(next === "grid" && infinite ? "gridInfinite" : next);
    setCardsBinderPage(0);
    resetScroll();
  };

  const changeInfinite = (next: boolean) => {
    if (view === "grid") setLayout(next ? "gridInfinite" : "grid");
    setCardsBinderPage(0);
    resetScroll();
  };

  const changeSearch = (next: string) => {
    setSearch(next);
    setCardsBinderPage(0);
    resetScroll();
  };

  useEffect(() => {
    if (previousMode.current === mode) return;
    previousMode.current = mode;
    setOpenCollection(null);

    if (scrollRef.current !== null) scrollRef.current.scrollTop = 0;
  }, [mode]);

  const changeKind = (next: CardKind | null) => {
    setCardsKind(next);
    resetScroll();
  };

  const changeRarity = (next: CardRarity | null) => {
    setCardsRarity(next);
    resetScroll();
  };

  const changeVariant = (next: CardVariant | null) => {
    setCardsVariant(next);
    resetScroll();
  };

  const changeSort = (next: string) => {
    applySort(mode, next);
    resetScroll();
  };

  const changeSortDir = (next: CardsSortDir) => {
    applySortDir(mode, next);
    resetScroll();
  };

  const data = collection.data;
  const total = data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const loadedCards = useMemo<CollectionItem[]>(
    () => (infinite && view === "grid" ? gridCards : (data?.items ?? [])),
    [data?.items, gridCards, infinite, view],
  );
  const suggestions = suggestionTitles(loadedCards);
  const onVisibleCardsChange = useAlbumImagePrefetch(loadedCards, mode, infinite, imageProxy);
  const activeSort = activeSortState(mode, sort, sortDir, collectionSort, collectionSortDir);
  const showPagination = paginationVisible(mode, view, infinite, total, data !== undefined);

  const openCollectionPage = (animeId: number, kind: "anime" | "manga") => {
    setRemoteImageScope(null);
    cancelRemoteImgQueue();
    setOpenCollection({ id: animeId, kind });
  };

  const detail =
    selected === null ? null : <CardDetail item={selected} onClose={() => setSelected(null)} />;

  const handleBack = useCallback<() => void>(() => {
    setOpenCollection(null);
    setRemoteImageScope(cardImageUrls(loadedCards));
  }, [setOpenCollection, loadedCards]);

  if (openCollection !== null) {
    return (
      <>
        <CollectionPageCards
          animeId={openCollection.id}
          collectionKind={openCollection.kind}
          onBack={handleBack}
          onOpenCard={setSelected}
        />
        {detail}
      </>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <renderParts.part1
        mode={mode}
        view={view}
        kind={kind}
        rarity={rarity}
        variant={variant}
        activeSort={activeSort}
        search={search}
        suggestions={suggestions}
        changeSearch={changeSearch}
        changeKind={changeKind}
        changeRarity={changeRarity}
        changeVariant={changeVariant}
        changeSort={changeSort}
        changeSortDir={changeSortDir}
        resetFilters={resetFilters}
        changeView={changeView}
        infinite={infinite}
        changeInfinite={changeInfinite}
        scrollRef={scrollRef}
        queryKind={queryKind}
        query={query}
        collection={collection}
        grid={grid}
        gridCards={gridCards}
        retryGrid={retryGrid}
        gridResetKey={gridResetKey}
        gridTotal={gridTotal}
        total={total}
        page={page}
        collectionSort={collectionSort}
        collectionSortDir={collectionSortDir}
        binder={binder}
        pageSize={pageSize}
        setSelected={setSelected}
        openCollectionPage={openCollectionPage}
        onVisibleCardsChange={onVisibleCardsChange}
      />
      <renderParts.part2
        showPagination={showPagination}
        total={total}
        page={page}
        lastPage={lastPage}
        from={from}
        to={to}
        t={t}
        scrollRef={scrollRef}
        detail={detail}
      />
    </div>
  );
}

export default AlbumCards;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  mode,
  view,
  kind,
  rarity,
  variant,
  activeSort,
  search,
  suggestions,
  changeSearch,
  changeKind,
  changeRarity,
  changeVariant,
  changeSort,
  changeSortDir,
  resetFilters,
  changeView,
  infinite,
  changeInfinite,
  scrollRef,
  queryKind,
  query,
  collection,
  grid,
  gridCards,
  retryGrid,
  gridResetKey,
  gridTotal,
  total,
  page,
  collectionSort,
  collectionSortDir,
  binder,
  pageSize,
  setSelected,
  openCollectionPage,
  onVisibleCardsChange,
}: {
  mode: import("@/types/store/cards").CardsAlbumMode;
  view: "binder" | "grid";
  kind: import("@/types/api/cards").CardKind | null;
  rarity: import("@/types/api/cards").CardRarity | null;
  variant: import("@/types/api/cards").CardVariant | null;
  activeSort: { sort: string; sortDir: import("@/types/store/cards").CardsSortDir };
  search: string;
  suggestions: string[];
  changeSearch: (next: string) => void;
  changeKind: (next: import("@/types/api/cards").CardKind | null) => void;
  changeRarity: (next: import("@/types/api/cards").CardRarity | null) => void;
  changeVariant: (next: import("@/types/api/cards").CardVariant | null) => void;
  changeSort: (next: string) => void;
  changeSortDir: (next: import("@/types/store/cards").CardsSortDir) => void;
  resetFilters: () => void;
  changeView: (next: "binder" | "grid") => void;
  infinite: boolean;
  changeInfinite: (next: boolean) => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  queryKind: import("@/types/api/cards").CardKind | null;
  query: string;
  collection: import("../../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    import("@/types/api/cards").CollectionPage,
    Error
  >;
  grid: import("../../../../../node_modules/@tanstack/react-query/build/modern/types").UseInfiniteQueryResult<
    import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").$<
      import("@/types/api/cards").CollectionPage,
      unknown
    >,
    Error
  >;
  gridCards: import("@/types/api/cards").CollectionItem[];
  retryGrid: () => Promise<
    import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").rn<
      import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").$<
        import("@/types/api/cards").CollectionPage,
        unknown
      >,
      Error
    >
  >;
  gridResetKey: string;
  gridTotal: number;
  total: number;
  page: number;
  collectionSort: import("@/types/api/cards").CollectionShelfSort;
  collectionSortDir: import("@/types/store/cards").CardsSortDir;
  binder: { ref: React.RefObject<HTMLDivElement | null>; columns: number };
  pageSize: number;
  setSelected: React.Dispatch<
    React.SetStateAction<import("@/types/api/cards").CollectionItem | null>
  >;
  openCollectionPage: (animeId: number, kind: "anime" | "manga") => void;
  onVisibleCardsChange: (visible: readonly import("@/types/api/cards").CollectionItem[]) => void;
}) {
  return (
    <>
      <AlbumToolbar
        mode={mode}
        view={view}
        kind={kind}
        rarity={rarity}
        variant={variant}
        sort={activeSort.sort}
        sortDir={activeSort.sortDir}
        search={search}
        suggestions={suggestions}
        onSearch={changeSearch}
        onKind={changeKind}
        onRarity={changeRarity}
        onVariant={changeVariant}
        onSort={changeSort}
        onSortDir={changeSortDir}
        onReset={resetFilters}
        onView={changeView}
        infinite={infinite}
        onInfinite={changeInfinite}
      />
      <div
        ref={scrollRef}
        className="scroll-edge-fade min-h-0 flex-1 [scrollbar-gutter:stable] overflow-x-clip overflow-y-auto p-2"
      >
        <AlbumBody
          mode={mode}
          view={view}
          hasFilters={queryKind !== null || rarity !== null || variant !== null || query !== ""}
          collection={collection}
          grid={{
            isPending: grid.isPending,
            isError: grid.isError,
            cards: gridCards,
            hasNextPage: grid.hasNextPage,
            isFetchingNextPage: grid.isFetchingNextPage,
            onLoadMore: grid.fetchNextPage,
            onRetry: retryGrid,
            resetKey: gridResetKey,
            infinite,
            total: gridTotal,
          }}
          scrollRef={scrollRef}
          total={total}
          page={page}
          collectionSort={collectionSort}
          collectionSortDir={collectionSortDir}
          columns={binder.columns}
          pageSize={pageSize}
          onRetry={() => collection.refetch()}
          onOpen={setSelected}
          onOpenCollection={openCollectionPage}
          onVisibleCardsChange={onVisibleCardsChange}
        />
      </div>
    </>
  );
}

function renderPart2({
  showPagination,
  total,
  page,
  lastPage,
  from,
  to,
  t,
  scrollRef,
  detail,
}: {
  showPagination: boolean;
  total: number;
  page: number;
  lastPage: number;
  from: number;
  to: number;
  t: ReturnType<typeof useI18n>["t"];
  scrollRef: React.RefObject<HTMLDivElement | null>;
  detail: React.JSX.Element | null;
}) {
  return (
    <>
      {showPagination && (
        <Pagination
          total={total}
          page={page}
          lastPage={lastPage}
          from={from}
          to={to}
          onPageChange={handlePageChange}
          statusText={t("collection.album.page", { page })}
          scrollRef={scrollRef}
        />
      )}
      {detail}
    </>
  );
}
