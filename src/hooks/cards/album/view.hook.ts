import { useCell } from "@hullperse/hp_utils/react";
import type { RefObject } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CARD_GRID_PAGE_SIZE, CARD_GRID_SEARCH_DEBOUNCE_MS } from "@/config/cards/grid.config";
import { cardImageUrls, suggestionTitles } from "@/lib/cards/album.utils";
import { isCardsCollectionSort, isCardsSort } from "@/lib/cards/guards.utils";
import { useBinderColumns } from "@/hooks/cards/binder.columns.hook";
import { useCardsImageProxy } from "@/hooks/cards/image.proxy.hook";
import { useAlbumImagePrefetch } from "@/hooks/cards/album.image.prefetch.hook";
import { useAlbumQueries } from "@/hooks/cards/album.queries.hook";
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

function useAlbumFilters(mode: CardsAlbumMode, scrollRef: RefObject<HTMLDivElement | null>) {
  const [layout, setLayout] = useState<CardsAlbumLayout>("grid");
  const view: "binder" | "grid" = layout === "binder" ? "binder" : "grid";
  const infinite = layout === "gridInfinite";
  const [search, setSearch] = useState<string>("");
  const [query] = useDebouncedValue(search.trim(), { wait: CARD_GRID_SEARCH_DEBOUNCE_MS });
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

  return {
    layout,
    view,
    infinite,
    search,
    query,
    resetFilters,
    changeView,
    changeInfinite,
    changeSearch,
    changeKind,
    changeRarity,
    changeVariant,
    changeSort,
    changeSortDir,
  };
}

export function useAlbumCardsView() {
  const imageProxy = useCardsImageProxy();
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
  const filters = useAlbumFilters(mode, scrollRef);
  const { layout, view, infinite, search, query } = filters;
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
    () => grid.data?.pages.flatMap((entry) => entry.items) ?? [],
    [grid.data],
  );
  const gridResetKey = `${queryKind ?? ""}:${rarity ?? ""}:${variant ?? ""}:${sort}:${sortDir}:${query}`;
  const gridTotal = grid.data?.pages[0]?.total ?? 0;

  useEffect(() => {
    if (previousMode.current === mode) return;
    previousMode.current = mode;
    setOpenCollection(null);

    if (scrollRef.current !== null) scrollRef.current.scrollTop = 0;
  }, [mode]);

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

  const handleBack = useCallback<() => void>(() => {
    setOpenCollection(null);
    setRemoteImageScope(cardImageUrls(loadedCards));
  }, [setOpenCollection, loadedCards]);

  return {
    mode,
    view,
    infinite,
    search,
    query,
    openCollection,
    kind,
    rarity,
    variant,
    activeSort,
    collectionSort,
    collectionSortDir,
    page,
    pageSize,
    selected,
    setSelected,
    scrollRef,
    binder,
    queryKind,
    collection,
    grid,
    gridCards,
    gridResetKey,
    gridTotal,
    total,
    lastPage,
    from,
    to,
    suggestions,
    onVisibleCardsChange,
    showPagination,
    openCollectionPage,
    handleBack,
    resetFilters: filters.resetFilters,
    changeView: filters.changeView,
    changeInfinite: filters.changeInfinite,
    changeSearch: filters.changeSearch,
    changeKind: filters.changeKind,
    changeRarity: filters.changeRarity,
    changeVariant: filters.changeVariant,
    changeSort: filters.changeSort,
    changeSortDir: filters.changeSortDir,
  };
}
