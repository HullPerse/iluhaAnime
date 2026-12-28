import type { ApiTransport } from "@/types/core/transport";
import type { StreamSourceId } from "@/types/player/stream";

export interface StreamApiConfig {
  transport?: ApiTransport;
  proxyUrl?: string | null | (() => string | null);
  proxyForSource?: (source: StreamSourceId) => string | null;
}

export interface AnimeLibAccount {
  tokenSaved: boolean;
  authorized: boolean;
  login: string | null;
}

export interface StreamSourcesInput {
  refresh?: boolean;
  episodeId: string;
  variantId: string;
}
