import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import { CaseSensitive, ChevronDown, ChevronUp, WholeWord, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { isTextEntryTarget } from "@/lib/core/hotkeys/filter.hotkeys.utils";
import {
  applyFindHighlights,
  clearFindHighlights,
  scrollMatchIntoView,
  searchPageFind,
  stepPageFindIndex,
} from "@/lib/core/search/page.find.utils";
import { useCell } from "@hullperse/hp_utils/react";
import {
  closeFindBar,
  findBarAtoms,
  setFindBarCaseSens,
  setFindBarWholeWords,
} from "@/store/find.bar.store";

const handleCloseFindBar: () => void = () => closeFindBar();

export function FindPanel({ virtualOnly }: { virtualOnly: boolean }) {
  const { t } = useI18n();
  const options = useCell(findBarAtoms.bar);
  const [query, setQuery] = useState<string>("");
  const [index, setIndex] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const collection = useMemo<import("@/types/core/page.find").PageFindCollection>(
    () =>
      searchPageFind(query, {
        caseSensitive: options.caseSensitive,
        wholeWords: options.wholeWords,
      }),
    [query, options.caseSensitive, options.wholeWords],
  );
  const total = collection.matches.length;
  const safeIndex = total === 0 ? -1 : Math.min(index, total - 1);
  const current = safeIndex < 0 ? 0 : safeIndex + 1;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    applyFindHighlights(collection.matches, safeIndex);
    scrollMatchIntoView(collection.matches[safeIndex]);

    return () => clearFindHighlights();
  }, [collection, safeIndex]);

  const step = useCallback<(delta: number) => void>(
    (delta: number): void => {
      if (total === 0) return;
      setIndex((prev) => stepPageFindIndex(prev, delta, total));
    },
    [total, setIndex],
  );

  useResolvedHotkeys<"find-next" | "find-prev">(
    [
      { id: "find-next", chord: "KeyN", repeat: "once", keybindId: "find.next" },
      { id: "find-prev", chord: "Shift+KeyN", repeat: "once", keybindId: "find.prev" },
    ],
    {
      ignore: (event) => isTextEntryTarget(event.target),
      onAction: (id) => step(id === "find-next" ? 1 : -1),
    },
  );

  const toggleClass = (active: boolean): string => (active ? "bg-secondary text-title-text" : "");
  const prevTitle = useKeybindTitle(t("findbar.prev"), "find.prev");
  const nextTitle = useKeybindTitle(t("findbar.next"), "find.next");

  const handleChange = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >(
    (event) => {
      setQuery(event.target.value);
      setIndex(0);
    },
    [setQuery, setIndex],
  );
  const handleKeyDown = useCallback<(event: ReactKeyboardEvent<HTMLInputElement>) => void>(
    (event) => {
      if (event.nativeEvent.isComposing) return;

      if (event.key === "Enter") {
        event.preventDefault();
        step(event.shiftKey ? -1 : 1);
      }
    },
    [step],
  );
  const handleStep = useCallback<() => void>(() => step(-1), [step]);
  const handleClick = useCallback<() => void>(() => step(1), [step]);
  const handleButtonClick = useCallback<() => void>(
    () => setFindBarCaseSens(!options.caseSensitive),
    [options],
  );

  return (
    <section
      data-find-bar
      role="search"
      aria-label={t("findbar.placeholder")}
      className="windows95-border bg-primary fixed right-2 bottom-8 z-(--z-toast) flex items-center gap-1 p-1"
    >
      <Input
        ref={inputRef}
        value={query}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={t("findbar.placeholder")}
        aria-label={t("findbar.placeholder")}
        spellCheck={false}
        className="w-48"
      />
      <span className="windows95-text text-text inline-block min-w-[9ch] text-xs whitespace-nowrap tabular-nums">
        {t("findbar.count", { current, total })}
      </span>
      <Button
        size="icon"
        className="h-5 w-5"
        title={prevTitle}
        aria-label={t("findbar.prev")}
        onClick={handleStep}
      >
        <ChevronUp className="size-3" />
      </Button>
      <Button
        size="icon"
        className="h-5 w-5"
        title={nextTitle}
        aria-label={t("findbar.next")}
        onClick={handleClick}
      >
        <ChevronDown className="size-3" />
      </Button>
      <Button
        size="icon"
        className={`h-5 w-5 ${toggleClass(options.caseSensitive)}`}
        hint={t("findbar.case")}
        aria-pressed={options.caseSensitive}
        onClick={handleButtonClick}
      >
        <CaseSensitive className="size-3" />
      </Button>
      <Button
        size="icon"
        className={`h-5 w-5 ${toggleClass(options.wholeWords)}`}
        hint={t("findbar.words")}
        aria-pressed={options.wholeWords}
        onClick={() => setFindBarWholeWords(!options.wholeWords)}
      >
        <WholeWord className="size-3" />
      </Button>
      {collection.truncated && (
        <span className="windows95-text text-hint text-xs" title={t("findbar.truncated")}>
          {t("findbar.truncated")}
        </span>
      )}
      {virtualOnly && (
        <span className="windows95-text text-hint text-xs" title={t("findbar.visible.only")}>
          {t("findbar.visible.only")}
        </span>
      )}
      <Button
        size="icon"
        className="h-5 w-5"
        hint={t("findbar.close")}
        onClick={handleCloseFindBar}
      >
        <X className="size-3" />
      </Button>
    </section>
  );
}
