import type { fetchMangaCatalog } from "@/api/manga.api";

import type * as z from "zod/mini";

import type { mangaFilterSchema, mangaLinkSchema } from "@/schemas/manga.catalog.schema";
import type { MangaSource } from "@/types/manga/source";

export type MangaCatalogFilters = z.infer<typeof mangaFilterSchema>;
export type MangaCatalogLocation = z.infer<typeof mangaLinkSchema>;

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

export interface MangaCatalogCaps {
  source: MangaSource;
  supportsEmptyQuery: boolean;
  supportsRandom: boolean;
  sorts: MangaSortOption[];
  sortTypes: MangaSortOption[];
  filters: MangaFilterDefinition[];
}

export type MangaCatalogPage = Awaited<ReturnType<typeof fetchMangaCatalog>>;

export type NumericFilterKey =
  | "yearMin"
  | "yearMax"
  | "chaptersMin"
  | "chaptersMax"
  | "ratingMin"
  | "ratingMax";

export type RangeConfig = {
  min: number;
  max: number;
  step: number;
  from: NumericFilterKey;
  to: NumericFilterKey;
};
