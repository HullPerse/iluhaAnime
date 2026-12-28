import type { BaseUIEvent } from "@base-ui/react/types";
import type { ChangeEvent, MouseEvent as ReactMouseEvent } from "react";
import { Search } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { characterGuessChoices } from "@/lib/daily/character.search.utils";
import type { CharacterGuessChoice } from "@/types/api/characters";
import { createListNavHandler } from "@/lib/ui/keyboard.utils";
import type { CharacterIndexEntry } from "@/types/api/characters";

const handlePreventDefault: (
  event: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>,
) => void = (event) => event.preventDefault();

function CharacterGuessField({
  id,
  label,
  value,
  entries,
  checked,
  solved,
  disabled,
  onValueChange,
  onBlur,
}: {
  id: string;
  label: string;
  value: string;
  entries: readonly CharacterIndexEntry[];
  checked: boolean;
  solved: boolean;
  disabled: boolean;
  onValueChange: (value: string) => void;
  onBlur: () => void;
}) {
  const { t } = useI18n();
  const [focused, setFocused] = useState<boolean>(false);
  const [dismissed, setDismissed] = useState<boolean>(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const choices = useMemo<CharacterGuessChoice[]>(
    () => (focused && !checked ? characterGuessChoices(entries, value) : []),
    [checked, entries, focused, value],
  );
  const open = focused && !dismissed && !checked && !disabled && value.trim().length >= 2;
  const showList = open && choices.length > 0;
  const showEmpty = open && choices.length === 0;

  useEffect(() => {
    setActiveIndex(choices.length > 0 ? 0 : -1);
  }, [choices]);

  useEffect(() => {
    if (!showList || activeIndex < 0) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, showList]);

  const choose = (choice: CharacterGuessChoice) => {
    onValueChange(choice.name);
    setDismissed(true);
    setActiveIndex(-1);
  };

  const chooseAt = (index: number) => {
    const choice = choices[index];

    if (choice) choose(choice);
  };

  const navigation = createListNavHandler<HTMLInputElement>({
    activeIndex: showList ? activeIndex : -1,
    count: showList ? choices.length : 0,
    enabled: showList,
    setActiveIndex,
    onEnter: chooseAt,
    onTab: chooseAt,
    onEscape: () => {
      if (!open) return false;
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
      onValueChange(event.target.value);
    },
    [setDismissed, onValueChange],
  );
  const handleFocus = useCallback<() => void>(() => {
    setFocused(true);
    setDismissed(false);
  }, [setFocused, setDismissed]);
  const handleBlur = useCallback<() => void>(() => {
    setFocused(false);
    setActiveIndex(-1);
    onBlur();
  }, [setFocused, setActiveIndex, onBlur]);

  return (
    <div className="daily-search">
      <renderParts.part1
        id={id}
        label={label}
        inputRef={inputRef}
        value={value}
        checked={checked}
        solved={solved}
        disabled={disabled}
        handleChange={handleChange}
        handleFocus={handleFocus}
        handleBlur={handleBlur}
        handleKeyDown={handleKeyDown}
        showList={showList}
        listboxId={listboxId}
        activeId={activeId}
      />

      <renderParts.part2
        showList={showList}
        listRef={listRef}
        listboxId={listboxId}
        choices={choices}
        activeIndex={activeIndex}
        setActiveIndex={setActiveIndex}
        choose={choose}
        inputRef={inputRef}
        showEmpty={showEmpty}
        t={t}
        checked={checked}
        id={id}
        solved={solved}
      />
    </div>
  );
}

export default CharacterGuessField;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  id,
  label,
  inputRef,
  value,
  checked,
  solved,
  disabled,
  handleChange,
  handleFocus,
  handleBlur,
  handleKeyDown,
  showList,
  listboxId,
  activeId,
}: {
  id: string;
  label: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  value: string;
  checked: boolean;
  solved: boolean;
  disabled: boolean;
  handleChange: (event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  handleFocus: () => void;
  handleBlur: () => void;
  handleKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  showList: boolean;
  listboxId: string;
  activeId: string | undefined;
}) {
  return (
    <>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <Search />
      <Input
        ref={inputRef}
        id={id}
        className="daily-search-input"
        value={value}
        placeholder={label}
        readOnly={checked}
        aria-invalid={checked && !solved}
        aria-describedby={checked ? `${id}-status` : undefined}
        disabled={disabled}
        maxLength={160}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listboxId}
        aria-activedescendant={activeId}
      />
    </>
  );
}

function renderPart2({
  showList,
  listRef,
  listboxId,
  choices,
  activeIndex,
  setActiveIndex,
  choose,
  inputRef,
  showEmpty,
  t,
  checked,
  id,
  solved,
}: {
  showList: boolean;
  listRef: React.RefObject<HTMLDivElement | null>;
  listboxId: string;
  choices: import("@/types/api/characters").CharacterGuessChoice[];
  activeIndex: number;
  setActiveIndex: React.Dispatch<React.SetStateAction<number>>;
  choose: (choice: import("@/types/api/characters").CharacterGuessChoice) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  showEmpty: boolean;
  t: ReturnType<typeof useI18n>["t"];
  checked: boolean;
  id: string;
  solved: boolean;
}) {
  return (
    <>
      {showList && (
        <div
          ref={listRef}
          id={listboxId}
          className="windows95-border daily-suggestions daily-character-suggestions"
          role="listbox"
        >
          {choices.map((choice, index) => (
            <Button
              variant="bare"
              size="none"
              key={choice.id}
              id={`${listboxId}-option-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              data-index={index}
              className="daily-suggestion"
              onMouseDown={handlePreventDefault}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => {
                choose(choice);
                inputRef.current?.focus();
              }}
            >
              <span className="daily-suggestion-copy">
                <strong>{choice.name}</strong>
                {choice.alias !== null && (
                  <span className="daily-suggestion-meta">{choice.alias}</span>
                )}
              </span>
            </Button>
          ))}
        </div>
      )}

      {showEmpty && (
        <div
          className="daily-suggestions daily-suggestions-state daily-character-suggestions"
          role="status"
        >
          {t("collection.game.guess.empty")}
        </div>
      )}

      {checked && (
        <span id={`${id}-status`} className="sr-only">
          {t(solved ? "collection.game.characters.correct" : "collection.game.characters.wrong")}
        </span>
      )}
    </>
  );
}
