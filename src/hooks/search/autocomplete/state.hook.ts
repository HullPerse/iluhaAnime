import { useCell } from "@hullperse/hp_utils/react";
import { isString } from "@hullperse/hp_utils/is";
import { useId, useMemo, useRef, useState } from "react";

import { AUTOCOMPLETE_HISTORY_LIMIT } from "@/config/search/autocomplete.config";
import { useSpellInteraction } from "@/hooks/search/spell.interaction.hook";
import { groupSuggestions, rankHistoryEntries } from "@/lib/core/anilist/suggestions.utils";
import { computeGhostValue } from "@/lib/search/search.highlight.utils";
import { spellRangeOf } from "@/lib/search/spell.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { AutoStateOptions } from "@/types/search/autocomplete/input";
import type { HighlightRange, SearchSuggestion, SuggestionSection } from "@/types/search/search";

export function useAutocompleteState({
  spellCheck,
  onApplySpellFix,
  onAddWordToDictionary,
  value,
  history,
  historyStats,
  historyScope,
  spellCorrections,
  suggestions,
  completion,
}: AutoStateOptions) {
  const [dismissed, setDismissed] = useState<boolean>(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [focused, setFocused] = useState<boolean>(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const { handleSpellClick, handleSpellContextMenu: handleSpellCtxMenu } = useSpellInteraction(
    backdropRef,
    spellCheck,
    onApplySpellFix,
    onAddWordToDictionary,
  );
  const [menuWidth, setMenuWidth] = useState<number | undefined>(undefined);
  const listboxId = useId();

  const mode = useCell(settingsAtoms.autocompleteMode);
  const enabled = mode !== "off";
  const currentValue = isString(value) ? value : "";
  const isEmptyQuery = currentValue.trim().length === 0;

  const emptyHistorySugs = useMemo<{ kind: "history"; score: number; value: string }[]>(
    () =>
      rankHistoryEntries(history ?? [], historyStats, AUTOCOMPLETE_HISTORY_LIMIT, historyScope).map(
        (entry) => ({
          kind: "history",
          score: 0,
          value: entry,
        }),
      ),
    [history, historyStats, historyScope],
  );

  const spellItems = useMemo<SearchSuggestion[]>(
    () =>
      spellCorrections.map((correction) => ({
        kind: "spell",
        score: 0,
        value: correction,
      })),
    [spellCorrections],
  );

  const { items: groupedSuggestions, sections } = useMemo<{
    items: SearchSuggestion[];
    sections: SuggestionSection[];
  }>(
    () => groupSuggestions(isEmptyQuery ? emptyHistorySugs : [...spellItems, ...suggestions]),
    [emptyHistorySugs, isEmptyQuery, spellItems, suggestions],
  );

  const showMenu =
    enabled && mode !== "inline" && !dismissed && focused && groupedSuggestions.length > 0;
  const showSpellPanel = focused && !dismissed && !showMenu && spellCorrections.length > 0;
  const safeActiveIndex = showMenu ? Math.min(activeIndex, groupedSuggestions.length - 1) : -1;
  const activeSuggestion = safeActiveIndex >= 0 ? groupedSuggestions[safeActiveIndex] : undefined;
  const ghostValue = computeGhostValue({
    mode,
    enabled,
    dismissed,
    focused,
    activeSuggestion,
    completion,
    currentValue,
  });
  const ghostSuffix = ghostValue ? ghostValue.slice(currentValue.length) : "";
  const spellRanges = useMemo<readonly HighlightRange[]>(
    () => spellRangeOf(spellCheck),
    [spellCheck],
  );

  return {
    setDismissed,
    setActiveIndex,
    setFocused,
    listRef,
    inputRef,
    scrollRef,
    backdropRef,
    wrapRef,
    handleSpellClick,
    handleSpellCtxMenu,
    menuWidth,
    setMenuWidth,
    listboxId,
    mode,
    enabled,
    currentValue,
    isEmptyQuery,
    groupedSuggestions,
    sections,
    showMenu,
    showSpellPanel,
    safeActiveIndex,
    activeSuggestion,
    ghostValue,
    ghostSuffix,
    spellRanges,
  };
}
