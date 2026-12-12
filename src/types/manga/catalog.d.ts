import type * as z from "zod/mini";

import type {
  mangaCatalogFilterSchema,
  mangaCatalogLinkSchema,
} from "@/schemas/mangaCatalog.schema";
import type { MangaSource } from "@/types/manga/source";

export type MangaCatalogFilters = z.infer<typeof mangaCatalogFilterSchema>;
export type MangaCatalogLocation = z.infer<typeof mangaCatalogLinkSchema>;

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
