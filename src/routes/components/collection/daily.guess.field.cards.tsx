import type { BaseUIEvent } from "@base-ui/react/types";
import type { ChangeEvent, MouseEvent as ReactMouseEvent } from "react";
import { Search, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { Button } from "@/components/ui/button.component";
import Image from "@/components/ui/image.component";
import { Input } from "@/components/ui/input.component";
import { useGuessSuggestions } from "@/hooks/daily/search.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { createListNavHandler } from "@/lib/ui/keyboard.utils";
import type { DailyGuessSuggestion } from "@/types/ui/daily";

function fieldVisibility({
  dismissed,
  focused,
  loading,
  query,
  selected,
  suggestionCount,
}: {
  dismissed: boolean;
  focused: boolean;
  loading: boolean;
  query: string;
  selected: DailyGuessSuggestion | null;
  suggestionCount: number;
}): { showList: boolean; showLoading: boolean; showState: boolean } {
  const open = focused && !dismissed && selected === null;
  const typing = query.trim().length >= 2;

  return {
    showList: open && suggestionCount > 0,
    showLoading: open && typing && loading,
    showState: open && typing && !loading && suggestionCount === 0,
  };
}

const handlePreventDefault: (
  event: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>,
) => void = (event) => event.preventDefault();

function DailyGuessField({
  enabled,
  onQueryChange,
  onSelect,
  pending,
  query,
  selected,
}: {
  enabled: boolean;
  onQueryChange: (value: string) => void;
  onSelect: (suggestion: DailyGuessSuggestion | null) => void;
  pending: boolean;
  query: string;
  selected: DailyGuessSuggestion | null;
}) {
  const { t } = useI18n();
  const [focused, setFocused] = useState<boolean>(false);
  const [dismissed, setDismissed] = useState<boolean>(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const { suggestions, loading } = useGuessSuggestions(query, enabled && selected === null);
  const { showList, showLoading, showState } = fieldVisibility({
    dismissed,
    focused,
    loading,
    query,
    selected,
    suggestionCount: suggestions.length,
  });

  useEffect(() => {
    setActiveIndex(suggestions.length > 0 ? 0 : -1);
  }, [suggestions]);

  useEffect(() => {
    if (!showList || activeIndex < 0) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, showList]);

  const choose = (suggestion: DailyGuessSuggestion) => {
    onSelect(suggestion);
    onQueryChange(suggestion.title);
    setDismissed(true);
    setActiveIndex(-1);
  };

  const chooseAt = (index: number) => {
    const suggestion = suggestions[index];

    if (suggestion) choose(suggestion);
  };

  const navigation = createListNavHandler<HTMLInputElement>({
    activeIndex: showList ? activeIndex : -1,
    count: showList ? suggestions.length : 0,
    enabled: showList,
    setActiveIndex,
    onEnter: chooseAt,
    onTab: chooseAt,
    onEscape: () => {
      if (!showList) return false;
      setDismissed(true);
      setActiveIndex(-1);

      return true;
    },
  });

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    navigation(event);
  };

  const activeId = showList && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined;

  const handleChange = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >(
    (event) => {
      setDismissed(false);
      onSelect(null);
      onQueryChange(event.target.value);
    },
    [setDismissed, onSelect, onQueryChange],
  );
  const handleFocus = useCallback<() => void>(() => {
    setFocused(true);
    setDismissed(false);
  }, [setFocused, setDismissed]);
  const handleBlur = useCallback<() => void>(() => {
    setFocused(false);
    setActiveIndex(-1);
  }, [setFocused, setActiveIndex]);
  const handleClick = useCallback<() => void>(() => {
    onSelect(null);
    onQueryChange("");
    setDismissed(false);
    inputRef.current?.focus();
  }, [onSelect, onQueryChange, setDismissed, inputRef]);

  return (
    <>
      <renderParts.part1
        inputRef={inputRef}
        query={query}
        handleChange={handleChange}
        handleFocus={handleFocus}
        handleBlur={handleBlur}
        handleKeyDown={handleKeyDown}
        t={t}
        showList={showList}
        listboxId={listboxId}
        activeId={activeId}
        pending={pending}
        selected={selected}
        handleClick={handleClick}
        listRef={listRef}
        suggestions={suggestions}
        activeIndex={activeIndex}
        setActiveIndex={setActiveIndex}
        choose={choose}
      />

      <renderParts.part2 showLoading={showLoading} t={t} showState={showState} />
    </>
  );
}

export default DailyGuessField;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  inputRef,
  query,
  handleChange,
  handleFocus,
  handleBlur,
  handleKeyDown,
  t,
  showList,
  listboxId,
  activeId,
  pending,
  selected,
  handleClick,
  listRef,
  suggestions,
  activeIndex,
  setActiveIndex,
  choose,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  query: string;
  handleChange: (event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  handleFocus: () => void;
  handleBlur: () => void;
  handleKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  t: ReturnType<typeof useI18n>["t"];
  showList: boolean;
  listboxId: string;
  activeId: string | undefined;
  pending: boolean;
  selected: import("@/types/ui/daily").DailyGuessSuggestion | null;
  handleClick: () => void;
  listRef: React.RefObject<HTMLDivElement | null>;
  suggestions: import("@/types/ui/daily").DailyGuessSuggestion[];
  activeIndex: number;
  setActiveIndex: React.Dispatch<React.SetStateAction<number>>;
  choose: (suggestion: import("@/types/ui/daily").DailyGuessSuggestion) => void;
}) {
  return (
    <>
      <div className="daily-search">
        <Search />
        <Input
          ref={inputRef}
          value={query}
          onChange={handleChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className="daily-search-input"
          placeholder={t("collection.game.guess.placeholder")}
          aria-label={t("collection.game.guess.placeholder")}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listboxId}
          aria-activedescendant={activeId}
          disabled={pending}
        />
      </div>

      {selected !== null && (
        <div className="windows95-border daily-selected">
          {selected.coverUrl !== null && (
            <Image src={selected.coverUrl} alt={selected.title} className="daily-selected-cover" />
          )}
          <div className="daily-selected-copy">
            <strong>{selected.title}</strong>
            <span>{t("collection.game.selected")}</span>
          </div>
          <Button
            type="button"
            size="icon"
            className="daily-mini-btn"
            hint={t("collection.game.clearAnswer")}
            onClick={handleClick}
          >
            <X className="size-3" />
          </Button>
        </div>
      )}

      {showList && (
        <div
          ref={listRef}
          id={listboxId}
          className="windows95-border daily-suggestions"
          role="listbox"
        >
          {suggestions.map((suggestion, index) => (
            <Button
              variant="bare"
              size="none"
              key={suggestion.id}
              id={`${listboxId}-option-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              data-index={index}
              className="daily-suggestion"
              onMouseDown={handlePreventDefault}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => {
                choose(suggestion);
                inputRef.current?.focus();
              }}
            >
              {suggestion.coverUrl !== null && (
                <Image src={suggestion.coverUrl} alt="" className="daily-suggestion-cover" />
              )}
              <span className="daily-suggestion-copy">
                <strong>{suggestion.title}</strong>
                <span className="daily-suggestion-meta">
                  {[suggestion.alias, suggestion.year, suggestion.format]
                    .filter((value) => value !== null)
                    .join(" / ")}
                </span>
              </span>
            </Button>
          ))}
        </div>
      )}
    </>
  );
}

function renderPart2({
  showLoading,
  t,
  showState,
}: {
  showLoading: boolean;
  t: ReturnType<typeof useI18n>["t"];
  showState: boolean;
}) {
  return (
    <>
      {showLoading && (
        <div className="daily-suggestions daily-suggestions-state" role="status">
          {t("collection.game.guess.loading")}
        </div>
      )}
      {showState && (
        <div className="daily-suggestions daily-suggestions-state" role="status">
          {t("collection.game.guess.empty")}
        </div>
      )}
    </>
  );
}
