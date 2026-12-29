import type { Dispatch, RefObject, SetStateAction } from "react";

import type {
  SearchFilters,
  SelectedSearchTorrent,
  SortDirection,
  SortKey,
  Source,
} from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";

export interface SearchActionsOptions {
  setSearchParams: Dispatch<SetStateAction<string>>;
  setSubmittedQuery: Dispatch<SetStateAction<string>>;
  setRawQuery: Dispatch<SetStateAction<string>>;
  setMaxPage: Dispatch<SetStateAction<number>>;
  data: Anime[] | undefined;
  rawQuery: string;
  filters: SearchFilters;
  serverSideSort: boolean;
  sortBy: SortKey;
  sortDirection: SortDirection;
  isPagedSource: boolean;
  searchResultsPerPage: number;
  nyaaPage: number;
  maxPage: number;
  setSource: Dispatch<SetStateAction<Source>>;
  setNyaaPage: Dispatch<SetStateAction<number>>;
  setSelectedTorrent: Dispatch<SetStateAction<SelectedSearchTorrent | null>>;
  magnetsRef: RefObject<Record<string, string>>;
  setMagnets: Dispatch<SetStateAction<Record<string, string>>>;
  setLoadingMagnet: Dispatch<SetStateAction<Record<string, boolean>>>;
}

export interface SearchResultsOptions extends Omit<SearchActionsOptions, "data"> {
  source: Source;
  submittedQuery: string;
  searchRequest: number;
  searchProxyUrls: Record<string, string>;
  fetchSourceRef: RefObject<Source | null>;
}
