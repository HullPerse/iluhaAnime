import {
  BookOpen,
  FileText,
  Globe,
  Keyboard,
  ListTree,
  Menu,
  Play,
  Search,
  Settings,
  TriangleAlert,
  X,
} from "lucide-react";
import { useState } from "react";

import { createMatch } from "@hullperse/hp_utils/match";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import type { KeybindScope } from "@/types/core/manifest";
import { useI18n } from "@/hooks/i18n.hook";
import { humanizeChord, parseChord } from "@/lib/core/hotkeys/chord.hotkeys.utils";
import { chordFromKeyEvent } from "@/lib/ui/keyboard.chord.utils";
import type { LiveModifiers } from "@/types/ui/keyboard.chord";

import { ChordChips } from "@/components/shared/keyboard/chord.keyboard";

const NO_MODIFIERS: LiveModifiers = { ctrl: false, alt: false, shift: false, meta: false };

const MODIFIER_BUTTONS: readonly { id: keyof LiveModifiers; label: string }[] = [
  { id: "ctrl", label: "Ctrl" },
  { id: "alt", label: "Alt" },
  { id: "shift", label: "Shift" },
  { id: "meta", label: "Win" },
];

const getScopeIcon = createMatch<KeybindScope>().exhaustive({
  global: Globe,
  settings: Settings,
  player: Play,
  "manga-reader": BookOpen,
  vim: Keyboard,
  find: Search,
  menu: Menu,
  tree: ListTree,
});

export function KeybindRecorder({
  currentChord,
  reservedChords,
  canReset,
  bare,
  actionTitle,
  actionId,
  scope,
  conflict,
  onPreview,
  onCommit,
  onReset,
  onCancel,
}: {
  currentChord: string | null;
  reservedChords: readonly string[];
  canReset: boolean;
  bare?: boolean;
  actionTitle?: string;
  actionId?: string;
  scope?: KeybindScope;
  conflict?: { name: string; scope: string } | null;
  onPreview?: (chord: string | null) => void;
  onCommit: (chord: string | null) => void;
  onReset: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(currentChord);
  const [live, setLive] = useState<LiveModifiers>(NO_MODIFIERS);

  const blocked = draft !== null && reservedChords.includes(draft);
  const dirty = draft !== currentChord;
  const ScopeIcon = scope ? getScopeIcon(scope) : FileText;

  const applyDraft = (next: string | null): void => {
    setDraft(next);
    onPreview?.(next);
  };

  const syncLive = (event: React.KeyboardEvent): void => {
    setLive({
      ctrl: event.ctrlKey,
      alt: event.altKey,
      shift: event.shiftKey,
      meta: event.metaKey,
    });
  };

  const capture = (event: React.KeyboardEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    syncLive(event);

    if (event.code === "Escape") {
      onCancel();

      return;
    }

    if (event.code === "Backspace") {
      applyDraft(null);

      return;
    }

    if (event.code === "Enter") {
      if (!blocked) onCommit(draft);

      return;
    }

    const next = chordFromKeyEvent(event, live);

    if (next && parseChord(next)) applyDraft(next);
  };

  if (bare) {
    return (
      <div
        tabIndex={0}
        role="textbox"
        aria-label={t("settings.keybinds.record.placeholder")}
        data-vim-disabled=""
        onKeyDownCapture={capture}
        className="windows95-active-border bg-primary flex min-h-9 items-center justify-center gap-1 px-1 outline-none"
      >
        {draft ? (
          <ChordChips chord={draft} />
        ) : (
          <span className="text-hint text-xs select-none">
            {t("settings.keybinds.record.placeholder")}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <renderParts.part1
        actionTitle={actionTitle}
        t={t}
        scope={scope}
        ScopeIcon={ScopeIcon}
        actionId={actionId}
        currentChord={currentChord}
        draft={draft}
        applyDraft={applyDraft}
        capture={capture}
        syncLive={syncLive}
        setLive={setLive}
        live={live}
        conflict={conflict}
        blocked={blocked}
      />
      <renderParts.part2
        canReset={canReset}
        onReset={onReset}
        t={t}
        dirty={dirty}
        blocked={blocked}
        onCommit={onCommit}
        draft={draft}
        onCancel={onCancel}
      />
    </div>
  );
}

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  actionTitle,
  t,
  scope,
  ScopeIcon,
  actionId,
  currentChord,
  draft,
  applyDraft,
  capture,
  syncLive,
  setLive,
  live,
  conflict,
  blocked,
}: {
  actionTitle: string | undefined;
  t: ReturnType<typeof useI18n>["t"];
  scope: import("@/types/core/manifest").KeybindScope | undefined;
  ScopeIcon: import("../../../../node_modules/lucide-react/dist/lucide-react").LucideIcon;
  actionId: string | undefined;
  currentChord: string | null;
  draft: string | null;
  applyDraft: (next: string | null) => void;
  capture: (event: React.KeyboardEvent<Element>) => void;
  syncLive: (event: React.KeyboardEvent<Element>) => void;
  setLive: React.Dispatch<React.SetStateAction<import("@/types/ui/keyboard.chord").LiveModifiers>>;
  live: import("@/types/ui/keyboard.chord").LiveModifiers;
  conflict: { name: string; scope: string } | null | undefined;
  blocked: boolean;
}) {
  return (
    <>
      {actionTitle && (
        <fieldset className="border-border border px-1 pt-1 pb-2">
          <legend className="px-1 text-xs">{t("settings.keybinds.record.action")}</legend>
          <div className="flex items-center gap-2 px-1">
            <span data-scope-icon={scope ?? "unknown"}>
              <ScopeIcon className="text-hint size-8 shrink-0" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs">{actionTitle}</div>
              {actionId && <div className="text-hint truncate text-xs">{actionId}</div>}
            </div>
          </div>
        </fieldset>
      )}
      <fieldset className="border-border border px-1 pt-1 pb-2">
        <legend className="px-1 text-xs">{t("settings.keybinds.record.currentChord")}</legend>
        <div className="flex items-center gap-1 px-1">
          <div className="windows95-border bg-field flex min-h-[var(--ui-control-height)] min-w-0 flex-1 items-center px-1.5">
            {currentChord ? (
              <ChordChips chord={currentChord} />
            ) : (
              <span className="text-hint shrink-0 text-xs select-none">
                {t("settings.keybinds.unbound")}
              </span>
            )}
          </div>
          <Button size="default" disabled={draft === null} onClick={() => applyDraft(null)}>
            {t("settings.keybinds.record.clear")}
          </Button>
        </div>
      </fieldset>
      <fieldset className="border-border border px-1 pt-1 pb-2">
        <legend className="px-1 text-xs">{t("settings.keybinds.record.newChord")}</legend>
        <div className="relative px-1">
          <Input
            readOnly
            data-vim-disabled=""
            value={draft ? humanizeChord(draft) : ""}
            placeholder={t("settings.keybinds.record.placeholder")}
            aria-label={t("settings.keybinds.record.placeholder")}
            onKeyDownCapture={capture}
            onKeyUpCapture={syncLive}
            onBlur={() => setLive(NO_MODIFIERS)}
            className="pr-8"
          />
          <button
            type="button"
            aria-label={t("settings.keybinds.record.clear")}
            onClick={() => applyDraft(null)}
            className="windows95-active-border bg-primary absolute top-1/2 right-2 inline-flex size-5 -translate-y-1/2 items-center justify-center opacity-70 hover:cursor-pointer hover:opacity-100"
            style={{ visibility: draft ? "visible" : "hidden" }}
          >
            <X className="size-3" />
          </button>
        </div>
        <div className="flex items-center gap-1 px-1 pt-1" aria-hidden="true">
          {MODIFIER_BUTTONS.map((modifier) => (
            <span
              key={modifier.id}
              className={`windows95-border inline-flex min-h-[var(--ui-control-height)] items-center px-1.5 text-xs select-none ${
                live[modifier.id] ? "bg-primary text-text" : "bg-field text-hint"
              }`}
            >
              {modifier.label}
            </span>
          ))}
          <span className="text-hint text-xs select-none">+</span>
          <div className="windows95-border bg-field flex min-h-[var(--ui-control-height)] min-w-12 flex-1 items-center justify-center px-1">
            {draft && <span className="truncate text-xs">{humanizeChord(draft)}</span>}
          </div>
        </div>
        <span className="text-hint px-1 text-xs select-none">
          {t("settings.keybinds.record.hint")}
        </span>
        {conflict && (
          <div className="flex gap-1 px-1 pt-1">
            <TriangleAlert className="text-destructive size-3.5 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-destructive text-xs">
                {t("settings.keybinds.record.conflictUsed")}
              </div>
              <div className="truncate text-xs">
                {conflict.name} ({conflict.scope})
              </div>
            </div>
          </div>
        )}
      </fieldset>
      {blocked && (
        <span className="text-destructive px-0.5 text-xs select-none">
          {t("settings.keybinds.record.reserved")}
        </span>
      )}
    </>
  );
}

function renderPart2({
  canReset,
  onReset,
  t,
  dirty,
  blocked,
  onCommit,
  draft,
  onCancel,
}: {
  canReset: boolean;
  onReset: () => void;
  t: ReturnType<typeof useI18n>["t"];
  dirty: boolean;
  blocked: boolean;
  onCommit: (chord: string | null) => void;
  draft: string | null;
  onCancel: () => void;
}) {
  return (
    <div className="flex gap-1">
      <Button size="default" variant="secondary" disabled={!canReset} onClick={onReset}>
        {t("settings.keybinds.record.reset")}
      </Button>
      <span className="min-w-0 flex-1" />
      <Button size="default" disabled={!dirty || blocked} onClick={() => onCommit(draft)}>
        {t("common.ok")}
      </Button>
      <Button size="default" variant="ghost" onClick={onCancel}>
        {t("common.cancel")}
      </Button>
    </div>
  );
}
