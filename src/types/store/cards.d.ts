import type { CardsCollectionSort, CardsSort, CardsSortDir } from "@/types/store/cards";

import type { Cell } from "@/types/core/signal";
import type { CardKind, CardRarity, CardVariant, CollectionShelfSort } from "@/types/api/cards";

export type CardsTab = "packs" | "album" | "shop" | "gifts" | "game";
export type CardsSort = "recent" | "value" | "rarity" | "variant" | "title" | "kind";
export type CardsSortDir = "asc" | "desc";
export type CardsCollectionSort = CollectionShelfSort;
export type CardsAlbumMode = "all" | "collections";
export type CardsAlbumLayout = "grid" | "gridInfinite" | "binder";

export interface CardsUiState {
  tab: CardsTab;
  kind: CardKind | null;
  rarity: CardRarity | null;
  variant: CardVariant | null;
  sort: CardsSort;
  sortDir: CardsSortDir;
  collectionSort: CardsCollectionSort;
  collectionSortDir: CardsSortDir;
  albumMode: CardsAlbumMode;
  binderPage: number;
  revealOpen: boolean;
  packsReadAt: number;
  albumReadAt: number;
  packsNewSince: number;
  albumNewSince: number;
}

export interface CardsUiAtoms {
  tab: Cell<CardsTab>;
  kind: Cell<CardKind | null>;
  rarity: Cell<CardRarity | null>;
  variant: Cell<CardVariant | null>;
  sort: Cell<CardsSort>;
  sortDir: Cell<CardsSortDir>;
  collectionSort: Cell<CardsCollectionSort>;
  collectionSortDir: Cell<CardsSortDir>;
  albumMode: Cell<CardsAlbumMode>;
  binderPage: Cell<number>;
  revealOpen: Cell<boolean>;
  packsReadAt: Cell<number>;
  albumReadAt: Cell<number>;
  packsNewSince: Cell<number>;
  albumNewSince: Cell<number>;
}

export interface CardsSignalStore {
  atoms: CardsUiAtoms;
  setTab: (tab: CardsTab) => void;
  setKind: (kind: CardKind | null) => void;
  setRarity: (rarity: CardRarity | null) => void;
  setVariant: (variant: CardVariant | null) => void;
  setSort: (sort: CardsSort) => void;
  setSortDir: (dir: CardsSortDir) => void;
  setCollectionSort: (sort: CardsCollectionSort) => void;
  setCollectionSortDir: (dir: CardsSortDir) => void;
  setAlbumMode: (mode: CardsAlbumMode) => void;
  setBinderPage: (page: number) => void;
  setRevealOpen: (open: boolean) => void;
  setPacksReadAt: (at: number) => void;
  setAlbumReadAt: (at: number) => void;
  setPacksNewSince: (at: number) => void;
  setAlbumNewSince: (at: number) => void;
  reset: () => void;
}

export interface SortState {
  sort: CardsSort;
  sortDir: CardsSortDir;
  collectionSort: CardsCollectionSort;
  collectionSortDir: CardsSortDir;
}

export interface SeenState {
  packsReadAt: number;
  albumReadAt: number;
}
