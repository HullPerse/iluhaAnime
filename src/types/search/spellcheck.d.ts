import type { SpellingOptions } from "@/types/search/search.resolve";
import type { SpellCheck } from "@/types/search/search";

export interface SpellCheckOptions extends SpellingOptions {
  debounceMs?: number;
}

export type SpellCacheDeps = {
  [K in keyof Required<SpellingOptions>]: Required<SpellingOptions>[K] | undefined;
} & { dictionary: string[] };

export interface SpellCacheEntry {
  deps: SpellCacheDeps;
  result: SpellCheck | null;
}
