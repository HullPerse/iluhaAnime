import type { QueryClient } from "@tanstack/react-query";

import type { MangaDetails, MangaSource } from "@/types/manga/api";

export interface MangaDetailPending {
  readonly controller: AbortController;
  readonly promise: Promise<MangaDetails>;
  readonly manual: boolean;
}

export interface MangaDetailRequest {
  readonly client: QueryClient;
  readonly key: string;
  readonly source: MangaSource;
  readonly id: string;
  readonly nsfw: boolean;
  readonly manual: boolean;
}
