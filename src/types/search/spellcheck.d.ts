import type { SearchAnimeSuggestion, SpellCheck } from "@/types/search/search";

export interface SpellCheckOptions {
  history?: string[];
  animeIndex?: SearchAnimeSuggestion[];
  extraValues?: { value: string }[];
  symSpell?: boolean;
  debounceMs?: number;
}

export interface SpellCacheDeps {
  history: string[] | undefined;
  animeIndex: SearchAnimeSuggestion[] | undefined;
  extraValues: { value: string }[] | undefined;
  symSpell: boolean | undefined;
  dictionary: string[];
}

export interface SpellCacheEntry {
  deps: SpellCacheDeps;
  result: SpellCheck | null;
}
