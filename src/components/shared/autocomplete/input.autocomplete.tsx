import type {
  FocusEvent as ReactFocusEvent,
  MouseEvent as ReactMouseEvent,
  UIEvent as ReactUIEvent,
} from "react";
import { cn } from "cn";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { Input } from "@/components/ui/input.component";
import { AUTOCOMPLETE_HISTORY_LIMIT } from "@/config/search/autocomplete.config";
import { handleSpellSaveTab, handleSpellTab, spellRangeOf } from "@/lib/search/spell.utils";
import { useSpellInteraction } from "@/hooks/search/spell.interaction.hook";
import { autocompleteFieldA11y, autoFieldClassName } from "@/lib/search/autocomplete.field.utils";
import { mergeRanges, splitByRanges } from "@hullperse/hp_utils/highlight";
import { computeGhostValue } from "@/lib/search/search.highlight.utils";
import { groupSuggestions, rankHistoryEntries } from "@/lib/core/anilist/suggestions.utils";
import type { SearchSuggestion } from "@/lib/core/anilist/suggestions.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { isString } from "@hullperse/hp_utils/is";
import { createListNavHandler } from "@/lib/ui/keyboard.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { AutoInputProps, HighlightRange } from "@/types/search/search";

import { BackdropLayer } from "@/components/shared/autocomplete/backdrop.autocomplete";
import { SuggestionMenu } from "@/components/shared/autocomplete/menu.autocomplete";
import { SpellCorrectionsPanel } from "@/components/shared/autocomplete/spell.corrections.panel.autocomplete";

const EMPTY_SUGGESTIONS: SearchSuggestion[] = [];
const EMPTY_CORRECTIONS: string[] = [];
const EMPTY_RANGES: readonly HighlightRange[] = [];

export function InlineAutoInput({
  className,
  completion,
  history,
  onAcceptCompletion,
  onBlur,
  onDismissCompletion,
  onFocus,
  onKeyDown,
  onRemoveHistory,
  onSelectSuggestion,
  onScroll,
  placement = "below",
  suggestions = EMPTY_SUGGESTIONS,
  highlightRanges = EMPTY_RANGES,
  spellCheck = null,
  spellCorrections = EMPTY_CORRECTIONS,
  onApplySpellCorrection: onApplySpellFix,
  onApplySpellCorrectionAt,
  onAddWordToDictionary,
  historyStats,
  historyScope,
  value,
  ...props
}: AutoInputProps) {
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
  } = useLogicPart2({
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
  });

  const listNavigationHandler = createListNavHandler<HTMLInputElement>({
    activeIndex: safeActiveIndex,
    count: groupedSuggestions.length,
    enabled: showMenu,
    setActiveIndex,
    onEnter: (index) => handleSuggestion(groupedSuggestions[index]),
    onTab: (index) => handleSuggestion(groupedSuggestions[index]),
    onEscape: () => {
      const condition = !ghostValue && !showMenu && !completion && spellCorrections.length === 0;

      if (condition) return false;
      setDismissed(true);
      setActiveIndex(-1);
      onDismissCompletion?.();

      return true;
    },
    onUnhandled: (event) => {
      const condition2 = event.key === "Tab" && !event.shiftKey && ghostValue && onAcceptCompletion;

      if (condition2) {
        event.preventDefault();
        onAcceptCompletion(ghostValue);

        return;
      }

      if (handleSpellTab(event, spellCheck, onApplySpellFix)) {
        return;
      }

      onKeyDown?.(event);
    },
  });

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (handleSpellSaveTab(event, spellCheck, onAddWordToDictionary)) {
      return;
    }

    listNavigationHandler(event);
  };

  const textFieldA11y = autocompleteFieldA11y(
    listboxId,
    safeActiveIndex,
    activeSuggestion,
    showMenu,
    mode,
    enabled,
  );
  const textFieldClassName = autoFieldClassName(hasHighlight);
  const ariaLabel =
    props["aria-label"] ?? (isString(props.placeholder) ? props.placeholder : undefined);

  const handleScroll = useCallback<(event: ReactUIEvent<HTMLInputElement, UIEvent>) => void>(
    (event) => {
      if (backdropRef.current) {
        backdropRef.current.scrollLeft = event.currentTarget.scrollLeft;
      }
      onScroll?.(event);
    },
    [backdropRef, onScroll],
  );
  const handleClick = useCallback<(event: ReactMouseEvent<HTMLInputElement, MouseEvent>) => void>(
    (event) => {
      if (!handleSpellClick(event)) props.onClick?.(event);
    },
    [handleSpellClick, props],
  );
  const handleContextMenu = useCallback<
    (event: ReactMouseEvent<HTMLInputElement, MouseEvent>) => void
  >(
    (event) => {
      if (!handleSpellCtxMenu(event)) props.onContextMenu?.(event);
    },
    [handleSpellCtxMenu, props],
  );
  const { handleBlur, handleFocus } = useLogicPart3({
    setFocused,
    setActiveIndex,
    onBlur,
    setDismissed,
    onFocus,
  });

  return (
    <div ref={wrapRef} className="relative min-w-0 flex-1">
      <div className={cn("relative", className)}>
        {enabled && (
          <div
            aria-hidden="true"
            className="bg-field pointer-events-none absolute inset-0 z-(--z-base)"
          />
        )}
        <BackdropLayer
          currentValue={currentValue}
          highlightSegments={highlightSegments}
          hasHighlight={hasHighlight}
          ghostSuffix={ghostSuffix}
          backdropRef={backdropRef}
        />
        <Input
          {...props}
          {...textFieldA11y}
          aria-label={ariaLabel}
          ref={inputRef}
          spellCheck={false}
          aria-keyshortcuts="Tab, Control+Tab, Enter, Escape, ArrowDown, ArrowUp, Home, End"
          className={textFieldClassName}
          onScroll={handleScroll}
          onClick={handleClick}
          onContextMenu={handleContextMenu}
          onBlur={handleBlur}
          onFocus={handleFocus}
          onKeyDown={handleInputKeyDown}
          value={value}
        />
        {showSpellPanel && (
          <SpellCorrectionsPanel
            corrections={spellCorrections}
            query={currentValue}
            onApplyAt={onApplySpellCorrectionAt}
            onSave={onAddWordToDictionary}
            placement={placement}
          />
        )}
        {showMenu && (
          <SuggestionMenu
            listboxId={listboxId}
            listRef={listRef}
            scrollRef={scrollRef}
            menuWidth={menuWidth}
            sections={sections}
            items={groupedSuggestions}
            activeIndex={safeActiveIndex}
            isEmptyQuery={isEmptyQuery}
            currentValue={currentValue}
            onHover={setActiveIndex}
            onSelect={handleSuggestion}
            onRemoveHistory={onRemoveHistory}
            placement={placement}
          />
        )}
      </div>
    </div>
  );
}

function useLogicPart1({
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
}: {
  spellCheck: import("@/types/search/search").SpellCheck | null;
  onApplySpellFix: ((spanIndex?: number) => void) | undefined;
  onAddWordToDictionary: ((spanIndex?: number) => void) | undefined;
  value: string | number | readonly string[] | undefined;
  history: string[] | undefined;
  historyStats: Record<string, import("@/types/search/search").SearchQueryStat> | undefined;
  historyScope: string | undefined;
  spellCorrections: string[];
  suggestions: import("@/types/search/search").SearchSuggestion[];
  completion: string | null | undefined;
}) {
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
    sections: import("@/types/search/search").SuggestionSection[];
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

function useLogicPart2({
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
}: {
  spellCheck: import("@/types/search/search").SpellCheck | null;
  onApplySpellFix: ((spanIndex?: number) => void) | undefined;
  onAddWordToDictionary: ((spanIndex?: number) => void) | undefined;
  value: string | number | readonly string[] | undefined;
  history: string[] | undefined;
  historyStats: Record<string, import("@/types/search/search").SearchQueryStat> | undefined;
  historyScope: string | undefined;
  spellCorrections: string[];
  suggestions: import("@/types/search/search").SearchSuggestion[];
  completion: string | null | undefined;
  highlightRanges: readonly import("@/types/search/search").HighlightRange[];
  onApplySpellCorrectionAt: ((correction: string) => void) | undefined;
  onSelectSuggestion: ((value: string) => void) | undefined;
  onAcceptCompletion: ((value: string) => void) | undefined;
}) {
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
  } = useLogicPart1({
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
  const highlightSegments = useMemo<import("@hullperse/hp_utils/types").HighlightToken[]>(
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

function useLogicPart3({
  setFocused,
  setActiveIndex,
  onBlur,
  setDismissed,
  onFocus,
}: {
  setFocused: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveIndex: React.Dispatch<React.SetStateAction<number>>;
  onBlur: React.FocusEventHandler<HTMLInputElement> | undefined;
  setDismissed: React.Dispatch<React.SetStateAction<boolean>>;
  onFocus: React.FocusEventHandler<HTMLInputElement> | undefined;
}) {
  const handleBlur = useCallback<(event: ReactFocusEvent<HTMLInputElement, Element>) => void>(
    (event) => {
      setFocused(false);
      setActiveIndex(-1);
      onBlur?.(event);
    },
    [setFocused, setActiveIndex, onBlur],
  );
  const handleFocus = useCallback<(event: ReactFocusEvent<HTMLInputElement, Element>) => void>(
    (event) => {
      setFocused(true);
      setDismissed(false);
      onFocus?.(event);
    },
    [setFocused, setDismissed, onFocus],
  );

  return { handleBlur, handleFocus };
}
