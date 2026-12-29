import type { ChangeEvent, RefCallback, RefObject } from "react";

import type { useAlbumQueries } from "@/hooks/cards/album.queries.hook";
import type { useI18n } from "@/hooks/i18n.hook";
import type {
  CardKind,
  CardRarity,
  CardVariant,
  CollectionItem,
  CollectionShelfSort,
} from "@/types/api/cards";
import type { SearchSuggestion } from "@/types/search/search";
import type { CardsAlbumMode, CardsSortDir } from "@/types/store/cards";

export type AlbumSearchProps = {
  showCardFilters: boolean;
  search: string;
  t: ReturnType<typeof useI18n>["t"];
  titleSuggestions: SearchSuggestion[];
  handleSearch: (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  onSearch: (value: string) => void;
  nextViewLabel: string;
  handleView: () => void;
  nextView: "binder" | "grid";
};

export type AlbumControlsProps = {
  t: ReturnType<typeof useI18n>["t"];
  handleStepPage: () => void;
  sortRowRef: RefCallback<HTMLDivElement>;
  sortOptions: { value: string; label: string }[];
  start: number;
  end: number;
  sort: string;
  onSortDir: (dir: CardsSortDir) => void;
  nextSortDir: CardsSortDir;
  onSort: (sort: string) => void;
  sortDir: CardsSortDir;
  handleClick: () => void;
  showCardFilters: boolean;
  kind: CardKind | null;
  kindOptions: { value: "all" | CardKind; label: string }[];
  handleKindChange: (value: "all" | CardKind) => void;
  rarity: CardRarity | null;
  rarityOptions: { value: "all" | CardRarity; label: string }[];
  handleRarityChange: (value: "all" | CardRarity) => void;
  variant: CardVariant | null;
  variantOptions: { value: "all" | CardVariant; label: string }[];
  handleVariantChange: (value: "all" | CardVariant) => void;
  onReset: () => void;
  view: "binder" | "grid";
  infinite: boolean;
  onInfinite: (infinite: boolean) => void;
};

export type AlbumContentProps = {
  mode: CardsAlbumMode;
  view: "binder" | "grid";
  kind: CardKind | null;
  rarity: CardRarity | null;
  variant: CardVariant | null;
  activeSort: { sort: string; sortDir: CardsSortDir };
  search: string;
  suggestions: string[];
  changeSearch: (next: string) => void;
  changeKind: (next: CardKind | null) => void;
  changeRarity: (next: CardRarity | null) => void;
  changeVariant: (next: CardVariant | null) => void;
  changeSort: (next: string) => void;
  changeSortDir: (next: CardsSortDir) => void;
  resetFilters: () => void;
  changeView: (next: "binder" | "grid") => void;
  infinite: boolean;
  changeInfinite: (next: boolean) => void;
  scrollRef: RefObject<HTMLDivElement | null>;
  queryKind: CardKind | null;
  query: string;
  collection: ReturnType<typeof useAlbumQueries>["collection"];
  grid: ReturnType<typeof useAlbumQueries>["grid"];
  gridCards: CollectionItem[];
  gridResetKey: string;
  gridTotal: number;
  total: number;
  page: number;
  collectionSort: CollectionShelfSort;
  collectionSortDir: CardsSortDir;
  binder: { ref: RefObject<HTMLDivElement | null>; columns: number };
  pageSize: number;
  onOpenCard: (card: CollectionItem) => void;
  openCollectionPage: (animeId: number, kind: "anime" | "manga") => void;
  onVisibleCardsChange: (visible: readonly CollectionItem[]) => void;
};

export type AlbumFooterProps = {
  showPagination: boolean;
  total: number;
  page: number;
  lastPage: number;
  from: number;
  to: number;
  t: ReturnType<typeof useI18n>["t"];
  scrollRef: RefObject<HTMLDivElement | null>;
  detail: React.JSX.Element | null;
};
