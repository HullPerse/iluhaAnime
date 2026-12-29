import type { Dispatch, FocusEventHandler, SetStateAction } from "react";

import type {
  AutoInputProps,
  HighlightRange,
  SearchQueryStat,
  SearchSuggestion,
  SpellCheck,
} from "@/types/search/search";

export interface AutoStateOptions {
  spellCheck: SpellCheck | null;
  onApplySpellFix: AutoInputProps["onApplySpellCorrection"];
  onAddWordToDictionary: AutoInputProps["onAddWordToDictionary"];
  value: AutoInputProps["value"];
  history: string[] | undefined;
  historyStats: Record<string, SearchQueryStat> | undefined;
  historyScope: string | undefined;
  spellCorrections: string[];
  suggestions: SearchSuggestion[];
  completion: string | null | undefined;
}

export interface AutoInputOptions extends AutoStateOptions {
  highlightRanges: readonly HighlightRange[];
  onApplySpellCorrectionAt: AutoInputProps["onApplySpellCorrectionAt"];
  onSelectSuggestion: AutoInputProps["onSelectSuggestion"];
  onAcceptCompletion: AutoInputProps["onAcceptCompletion"];
}

export interface AutoFocusOptions {
  setFocused: Dispatch<SetStateAction<boolean>>;
  setActiveIndex: Dispatch<SetStateAction<number>>;
  onBlur: FocusEventHandler<HTMLInputElement> | undefined;
  setDismissed: Dispatch<SetStateAction<boolean>>;
  onFocus: FocusEventHandler<HTMLInputElement> | undefined;
}
