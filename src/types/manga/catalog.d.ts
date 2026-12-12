import type { MangaSource } from "@/types/manga/source";

export interface MangaCatalogFilters {
  sortBy?: string;
  sortType?: "asc" | "desc";
  types?: string[];
  statuses?: string[];
  scanlateStatus?: string[];
  genres?: string[];
  genresExclude?: string[];
  tags?: string[];
  tagsExclude?: string[];
  demographics?: string[];
  contentRatings?: string[];
  translatedLanguages?: string[];
  countries?: string[];
  formats?: string[];
  yearMin?: number;
  yearMax?: number;
  chaptersMin?: number;
  chaptersMax?: number;
  ratingMin?: number;
  ratingMax?: number;
}

export type MangaFilterKind = "multi" | "select" | "range" | "boolean";

export interface MangaFilterOption {
  id: string;
  label: string;
}

export interface MangaFilterDefinition {
  key: string;
  label: string;
  kind: MangaFilterKind;
  options: MangaFilterOption[];
}

export interface MangaSortOption {
  id: string;
  label: string;
}

export interface MangaCatalogCapabilities {
  source: MangaSource;
  supportsEmptyQuery: boolean;
  supportsRandom: boolean;
  sorts: MangaSortOption[];
  sortTypes: MangaSortOption[];
  filters: MangaFilterDefinition[];
}
