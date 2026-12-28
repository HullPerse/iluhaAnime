import type { InputHTMLAttributes } from "react";

import { cn } from "cn";

import { getAriaAutocomplete } from "@/lib/search/search.highlight.utils";
import type { AutocompleteMode, SearchSuggestion } from "@/types/search/search";

export const autocompleteFieldA11y = (
  listboxId: string,
  activeIndex: number,
  activeSuggestion: SearchSuggestion | undefined,
  showMenu: boolean,
  mode: AutocompleteMode,
  enabled: boolean,
): Pick<
  InputHTMLAttributes<HTMLInputElement>,
  | "aria-activedescendant"
  | "aria-autocomplete"
  | "aria-controls"
  | "aria-expanded"
  | "aria-haspopup"
> => {
  return {
    "aria-activedescendant": activeSuggestion ? `${listboxId}-${activeIndex}` : undefined,
    "aria-autocomplete": getAriaAutocomplete(mode),
    "aria-controls": showMenu ? listboxId : undefined,
    "aria-expanded": showMenu || undefined,
    "aria-haspopup": enabled ? "listbox" : undefined,
  };
};

export const autoFieldClassName = (hasHighlight: boolean) => {
  return cn(
    "relative z-(--z-panel) h-full w-full bg-transparent",
    hasHighlight && "selection:bg-highlight/30 caret-text text-transparent",
  );
};
