import type { AnilistFilterParams } from "@/api/anilist.api";

export interface PagedSearchRequest {
  params: AnilistFilterParams;
  maxPages: number;
}
