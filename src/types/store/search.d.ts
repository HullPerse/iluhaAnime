import type { Persistor } from "@/types/core/persist";
import type { Cell } from "@/types/core/signal";
import type { AniListCollection, FavouriteAnime } from "@/types/anilist/anilist";
import type { CorrectionReason, SearchFilters, SearchStore } from "@/types/search/search";

export type SearchActionKeys =
  | "addQuery"
  | "clearAnimeIndex"
  | "resetAnimeSuggestions"
  | "indexAniList"
  | "recordSuggestion"
  | "recordSuggestionIgnored"
  | "removeQuery"
  | "addSpellWord"
  | "removeSpellWord"
  | "purgeExpired"
  | "clearScope"
  | "clearAllLearning"
  | "saveFilterPreset"
  | "deleteFilterPreset"
  | "setAnilistSearchQuery"
  | "setCrossSearchQuery"
  | "setResultSource"
  | "setFilters"
  | "setSortBy"
  | "setSortDirection"
  | "resetFilters";

export type SearchData = Omit<SearchStore, SearchActionKeys>;

export interface SearchSignalOptions {
  getStorage?: () => Storage | undefined;
  debounceMs?: number;
}

export interface SearchSignalStore {
  atoms: { [K in keyof SearchData]: Cell<SearchData[K]> };
  persistor: Persistor;
  addQuery: (query: string, scope?: string) => void;
  clearAnimeIndex: () => void;
  resetAnimeSuggestions: () => void;
  indexAniList: (
    lists: AniListCollection[],
    favourites: FavouriteAnime[],
    profileId: number | null,
  ) => void;
  recordSuggestion: (value: string, scope?: string, reason?: CorrectionReason) => void;
  recordSuggestionIgnored: (value: string, scope?: string) => void;
  removeQuery: (query: string, scope?: string) => void;
  addSpellWord: (word: string) => void;
  removeSpellWord: (word: string) => void;
  purgeExpiredStats: () => void;
  clearScope: (scope: string) => Promise<void>;
  clearAllLearning: () => Promise<void>;
  hydrateLearning: () => Promise<void>;
  saveFilterPreset: (name: string, filters: SearchFilters) => void;
  deleteFilterPreset: (name: string) => void;
  setAnilistSearchQuery: (query: string | null) => void;
  setCrossSearchQuery: (query: string | null) => void;
  setResultSource: (source: SearchStore["resultSource"]) => void;
  setFilters: (partial: Partial<SearchFilters>) => void;
  setSortBy: (sort: SearchData["sortBy"]) => void;
  setSortDirection: (dir: SearchData["sortDirection"]) => void;
  resetFilters: () => void;
  subscribeAll: (fn: () => void) => () => void;
}
