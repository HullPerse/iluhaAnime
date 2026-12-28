import type { TranslationKey } from "@/types/core/i18n";
import type { StreamSourceId } from "@/types/player/stream";

export interface StreamSourceConfig {
  id: StreamSourceId;
  name: string;
  mediaPrefix: string;
  pageSize: number;
  searchPlaceholder: TranslationKey;
  supportsFilters: boolean;
  supportsSort: boolean;
  supportsRandom: boolean;
  supportsAccount: boolean;
}
