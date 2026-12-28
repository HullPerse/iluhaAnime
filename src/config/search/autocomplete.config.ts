import { createMatch } from "@hullperse/hp_utils/match";
import type { SearchSuggestion } from "@/types/search/search";

export const AUTOCOMPLETE_HISTORY_LIMIT = 12;
export const SPELL_CORRECTION_LIMIT = 3;

export const getSuggestionKindLabel = createMatch<SearchSuggestion["kind"]>().exhaustive({
  anime: "search.suggestion.anime",
  manga: "app.manga",
  history: "search.suggestion.history",
  local: "search.suggestion.local",
  torrent: "search.suggestion.torrent",
  spell: "search.suggestion.spell",
});

export const KIND_ORDER: SearchSuggestion["kind"][] = [
  "spell",
  "anime",
  "manga",
  "history",
  "local",
  "torrent",
];
