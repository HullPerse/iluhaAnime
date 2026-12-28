import type {
  CardKind,
  CardRarity,
  CardVariant,
  CardsSeen,
  CollectionShelfSort,
} from "@/types/api/cards";
import type { Cell } from "@/types/core/signal";
import type { SortDirection } from "@/types/core/types";

export type CardsTab = "packs" | "album" | "shop" | "gifts" | "game";
export type CardsSort = "recent" | "value" | "rarity" | "variant" | "title" | "kind";
export type CardsSortDir = SortDirection;
export type CardsCollectionSort = CollectionShelfSort;
export type CardsAlbumMode = "all" | "collections";
export type CardsAlbumLayout = "grid" | "gridInfinite" | "binder";

export interface CardsUiState extends CardsSeen {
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
  packsNewSince: number;
  albumNewSince: number;
}

export type CardsUiAtoms = { [K in keyof CardsUiState]: Cell<CardsUiState[K]> };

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

export type SortState = Pick<
  CardsUiState,
  "sort" | "sortDir" | "collectionSort" | "collectionSortDir"
>;

export type SeenState = CardsSeen;
