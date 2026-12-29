import { mergeRanges, splitByRanges } from "@hullperse/hp_utils/highlight";
import type { HighlightToken } from "@hullperse/hp_utils/types";
import { useCallback, useEffect, useMemo } from "react";

import { useAutocompleteState } from "@/hooks/search/autocomplete/state.hook";
import type { AutoInputOptions } from "@/types/search/autocomplete/input";
import type { HighlightRange, SearchSuggestion } from "@/types/search/search";

const EMPTY_RANGES: readonly HighlightRange[] = [];

export function useAutocompleteInput({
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
  highlightRanges,
  onApplySpellCorrectionAt,
  onSelectSuggestion,
  onAcceptCompletion,
}: AutoInputOptions) {
  const {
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
  } = useAutocompleteState({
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
  });
  const highlightSegments = useMemo<HighlightToken[]>(
    () =>
      splitByRanges(
        currentValue,
        mergeRanges([...(highlightRanges ?? EMPTY_RANGES), ...spellRanges], currentValue.length),
      ),
    [currentValue, highlightRanges, spellRanges],
  );
  const hasHighlight = highlightSegments.some((s) => s.highlighted);

  useEffect(() => {
    setDismissed(false);
    setActiveIndex(-1);
  }, [setDismissed, setActiveIndex]);

  useEffect(() => {
    const input = inputRef.current;

    if (!input) return;
    const update = () => setMenuWidth(input.offsetWidth);
    update();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(input);

    return () => observer.disconnect();
  }, [inputRef, setMenuWidth]);

  useEffect(() => {
    if (!showMenu || safeActiveIndex < 0 || !listRef.current) return;
    listRef.current
      .querySelector<HTMLElement>(`[data-index="${safeActiveIndex}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [safeActiveIndex, showMenu, listRef]);

  useEffect(() => {
    if (showMenu) scrollRef.current?.scrollTo?.(0, 0);
  }, [showMenu, scrollRef]);

  const handleSuggestion = useCallback<(suggestion: SearchSuggestion) => void>(
    (suggestion: SearchSuggestion) => {
      if (suggestion.kind === "spell") {
        onApplySpellCorrectionAt?.(suggestion.value);
        setActiveIndex(-1);

        return;
      }

      onSelectSuggestion?.(suggestion.value);
      onAcceptCompletion?.(suggestion.value);
      setActiveIndex(-1);
    },
    [onSelectSuggestion, onAcceptCompletion, onApplySpellCorrectionAt, setActiveIndex],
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
    highlightSegments,
    hasHighlight,
    handleSuggestion,
  };
}
