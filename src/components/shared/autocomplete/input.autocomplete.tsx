import { cn } from "cn";
import { isString } from "@hullperse/hp_utils/is";
import type { KeyboardEvent } from "react";

import { BackdropLayer } from "@/components/shared/autocomplete/backdrop.autocomplete";

import { SuggestionMenu } from "@/components/shared/autocomplete/menu.autocomplete";
import { SpellCorrectionsPanel } from "@/components/shared/autocomplete/spell.corrections.panel.autocomplete";
import { Input } from "@/components/ui/input.component";
import { useAutocompleteFocus } from "@/hooks/search/autocomplete/focus.hook";
import { useAutocompleteInput } from "@/hooks/search/autocomplete/input.hook";
import { useInputHandlers } from "@/hooks/search/input/handlers.hook";
import { autocompleteFieldA11y, autoFieldClassName } from "@/lib/search/autocomplete.field.utils";
import { handleSpellSaveTab, handleSpellTab } from "@/lib/search/spell.utils";
import { createListNavHandler } from "@/lib/ui/keyboard.utils";
import type { AutoInputProps, HighlightRange, SearchSuggestion } from "@/types/search/search";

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
  const logic = useAutocompleteInput({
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
  const { handleInputKeyDown } = createInputKeyHandler({
    logic,
    completion,
    spellCorrections,
    onDismissCompletion,
    onAcceptCompletion,
    spellCheck,
    onApplySpellFix,
    onKeyDown,
    onAddWordToDictionary,
  });

  const textFieldA11y = autocompleteFieldA11y(
    logic.listboxId,
    logic.safeActiveIndex,
    logic.activeSuggestion,
    logic.showMenu,
    logic.mode,
    logic.enabled,
  );
  const textFieldClassName = autoFieldClassName(logic.hasHighlight);
  const ariaLabel =
    props["aria-label"] ?? (isString(props.placeholder) ? props.placeholder : undefined);

  const { handleScroll, handleClick, handleContextMenu } = useInputHandlers({
    backdropRef: logic.backdropRef,
    onScroll,
    props,
    handleSpellClick: logic.handleSpellClick,
    handleSpellCtxMenu: logic.handleSpellCtxMenu,
  });
  const { handleBlur, handleFocus } = useAutocompleteFocus({
    setFocused: logic.setFocused,
    setActiveIndex: logic.setActiveIndex,
    onBlur,
    setDismissed: logic.setDismissed,
    onFocus,
  });

  return (
    <div ref={logic.wrapRef} className="relative min-w-0 flex-1">
      <div className={cn("relative", className)}>
        {logic.enabled && (
          <div
            aria-hidden="true"
            className="bg-field pointer-events-none absolute inset-0 z-(--z-base)"
          />
        )}
        <BackdropLayer
          currentValue={logic.currentValue}
          highlightSegments={logic.highlightSegments}
          hasHighlight={logic.hasHighlight}
          ghostSuffix={logic.ghostSuffix}
          backdropRef={logic.backdropRef}
        />
        <Input
          {...props}
          {...textFieldA11y}
          aria-label={ariaLabel}
          ref={logic.inputRef}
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
        {logic.showSpellPanel && (
          <SpellCorrectionsPanel
            corrections={spellCorrections}
            query={logic.currentValue}
            onApplyAt={onApplySpellCorrectionAt}
            onSave={onAddWordToDictionary}
            placement={placement}
          />
        )}
        {logic.showMenu && (
          <SuggestionMenu
            listboxId={logic.listboxId}
            listRef={logic.listRef}
            scrollRef={logic.scrollRef}
            menuWidth={logic.menuWidth}
            sections={logic.sections}
            items={logic.groupedSuggestions}
            activeIndex={logic.safeActiveIndex}
            isEmptyQuery={logic.isEmptyQuery}
            currentValue={logic.currentValue}
            onHover={logic.setActiveIndex}
            onSelect={logic.handleSuggestion}
            onRemoveHistory={onRemoveHistory}
            placement={placement}
          />
        )}
      </div>
    </div>
  );
}

function createInputKeyHandler({
  logic,
  completion,
  spellCorrections,
  onDismissCompletion,
  onAcceptCompletion,
  spellCheck,
  onApplySpellFix,
  onKeyDown,
  onAddWordToDictionary,
}: {
  logic: ReturnType<typeof useAutocompleteInput>;
  completion: AutoInputProps["completion"];
  spellCorrections: string[];
  onDismissCompletion: AutoInputProps["onDismissCompletion"];
  onAcceptCompletion: AutoInputProps["onAcceptCompletion"];
  spellCheck: NonNullable<AutoInputProps["spellCheck"]> | null;
  onApplySpellFix: AutoInputProps["onApplySpellCorrection"];
  onKeyDown: AutoInputProps["onKeyDown"];
  onAddWordToDictionary: AutoInputProps["onAddWordToDictionary"];
}) {
  const listNavigationHandler = createListNavHandler<HTMLInputElement>({
    activeIndex: logic.safeActiveIndex,
    count: logic.groupedSuggestions.length,
    enabled: logic.showMenu,
    setActiveIndex: logic.setActiveIndex,
    onEnter: (index) => logic.handleSuggestion(logic.groupedSuggestions[index]),
    onTab: (index) => logic.handleSuggestion(logic.groupedSuggestions[index]),
    onEscape: () => {
      const condition =
        !logic.ghostValue && !logic.showMenu && !completion && spellCorrections.length === 0;

      if (condition) return false;
      logic.setDismissed(true);
      logic.setActiveIndex(-1);
      onDismissCompletion?.();

      return true;
    },
    onUnhandled: (event) => {
      const ghostValue = logic.ghostValue;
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

  return { handleInputKeyDown };
}
