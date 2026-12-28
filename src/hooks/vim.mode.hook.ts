import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { closeOpenContextMenus } from "@/lib/ui/context.menu.close.utils";
import {
  VIM_CONTENT_SELECTOR,
  VIM_LABEL_ALPHABET,
  VIM_SCROLL_LINE_PX,
  TREE_ROW_SELECTOR,
} from "@/config/settings/vim.config";
import { PLAYER_ROUTE } from "@/config/player/player.route.config";
import { flashTarget } from "@/lib/core/ui/flash.utils";
import { blurEditable, shouldBlurOnEscape } from "@/lib/core/hotkeys/blur.hotkeys.utils";
import { dispatchClick, dispatchFocus } from "@/lib/core/hotkeys/dispatch.hotkeys.utils";
import { createVimEngine } from "@/lib/core/hotkeys/engine.hotkeys.utils";
import type { VimCommand, VimEngine } from "@/types/core/engine.hotkeys";
import { reduceHintKey, scanHintTargets } from "@/lib/core/hotkeys/hints.hotkeys.utils";
import type { HintBadge } from "@/types/core/hints.hotkeys";
import {
  isInsideLayer,
  setHintsLayerVisible,
  topLayerElement,
} from "@/lib/core/hotkeys/layer.hotkeys.utils";
import { createPinTimer } from "@/lib/core/hotkeys/pin.hotkeys.utils";
import { resolveKeybinds } from "@/lib/search/resolve.hotkeys.utils";
import { focusTreeSibling } from "@/lib/ui/tabs.hotkeys.utils";
import type { Debouncer } from "@hullperse/hp_utils/debounce";
import { createMatch } from "@hullperse/hp_utils/match";
import { useCell } from "@hullperse/hp_utils/react";
import { closestScrollable, scrollAmount } from "@/lib/ui/scroll.utils";
import { registerOverlay } from "@/store/overlay.store";
import { settingsAtoms } from "@/store/settings.store";
import {
  closeHints,
  openHints,
  setVimBuffer,
  setVimCount,
  setVimPinned,
  vimAtoms,
} from "@/store/vim.store";

const LETTER_CODE = /^Key([A-Z])$/;

const getScrollDirection = createMatch<VimCommand>().exhaustive({
  hints: null,
  "scroll.down": "down",
  "scroll.up": "up",
  "scroll.half.down": "half.down",
  "scroll.half.up": "half.up",
  first: null,
  last: null,
  "edge.top": null,
  "edge.middle": null,
  "edge.bottom": null,
});

function isKeyboardExcluded(pathname: string): boolean {
  return pathname === PLAYER_ROUTE;
}

function letterFromCode(code: string): string | null {
  const match = LETTER_CODE.exec(code);

  return match ? match[1].toLowerCase() : null;
}

const getVimCommandKeybind = createMatch<Exclude<VimCommand, "first">>().exhaustive({
  hints: "vim.hints",
  "scroll.down": "vim.scroll.down",
  "scroll.up": "vim.scroll.up",
  "scroll.half.down": "vim.scroll.half.down",
  "scroll.half.up": "vim.scroll.half.up",
  last: "vim.last",
  "edge.top": "vim.edge.top",
  "edge.middle": "vim.edge.middle",
  "edge.bottom": "vim.edge.bottom",
});

export function useVimMode(): void {
  const { stateRef, closeLayerRef } = useLogicPart1();

  useEffect(() => setupVimMode(stateRef, closeLayerRef), [stateRef, closeLayerRef]);
}

function createHintHandlers({
  closeLayer,
  armPinTimer,
}: {
  closeLayer: () => void;
  armPinTimer: () => void;
}): { handleActiveKey: (event: KeyboardEvent) => void } {
  const activate = (badge: HintBadge): void => {
    if (badge.variant === "focus") {
      dispatchFocus(badge.element);
      closeLayer();

      return;
    }

    dispatchClick(badge.element, badge.variant);
    flashTarget(badge.element);
    const row =
      badge.element instanceof HTMLElement ? badge.element.closest("[data-tree-row]") : null;
    if (row instanceof HTMLElement) row.focus();
    closeLayer();
  };

  const handleActiveKey = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey) return;
    const letter = letterFromCode(event.code);

    if (!letter || !VIM_LABEL_ALPHABET.includes(letter)) return;
    event.preventDefault();
    event.stopPropagation();
    const { badges, buffer } = vimAtoms.hints.get();
    const result = reduceHintKey(badges, buffer, letter, event.altKey);

    if (result.outcome === "activate" && result.badge) {
      activate(result.badge);

      return;
    }

    if (result.outcome === "pin" && result.badge) {
      setVimPinned(result.badge.label);
      setVimBuffer(result.buffer);
      armPinTimer();

      return;
    }

    setVimBuffer(result.buffer);
  };

  return { handleActiveKey };
}

function resolveVimSurface(hovered: HTMLElement | null): HTMLElement | null {
  const fromHover = closestScrollable(hovered);

  if (fromHover) return fromHover;
  const active = document.activeElement;
  const fromFocus = closestScrollable(active instanceof HTMLElement ? active : null);

  if (fromFocus) return fromFocus;
  const marked = document.querySelector<HTMLElement>(VIM_CONTENT_SELECTOR);

  return marked ? closestScrollable(marked) : null;
}

function scrollVim(command: VimCommand, hovered: HTMLElement | null): void {
  const direction = getScrollDirection(command);

  if (!direction) return;

  if (topLayerElement()) return;
  const surface = resolveVimSurface(hovered);

  if (!surface) return;
  surface.scrollTop += scrollAmount(direction, surface.clientHeight, VIM_SCROLL_LINE_PX);
}

function openVimLayer({
  setEngineState,
  setUnregister,
  closeLayer,
}: {
  setEngineState: (state: "hints") => void;
  setUnregister: (fn: (() => void) | null) => void;
  closeLayer: () => void;
}): void {
  closeOpenContextMenus();
  const { badges, overflow } = scanHintTargets(topLayerElement() ?? document);

  if (badges.length === 0) return;
  openHints(badges, overflow);
  setHintsLayerVisible(true);
  setEngineState("hints");
  setUnregister(registerOverlay(closeLayer));
}

function scrollVimEdge(edge: "top" | "middle" | "bottom", hovered: HTMLElement | null): void {
  if (topLayerElement()) return;
  const surface = resolveVimSurface(hovered);

  if (!surface) return;
  const max = Math.max(0, surface.scrollHeight - surface.clientHeight);

  if (edge === "top") surface.scrollTop = 0;
  else if (edge === "bottom") surface.scrollTop = max;
  else surface.scrollTop = max / 2;
}

function treeRowFromVimEvent(event: KeyboardEvent): HTMLElement | null {
  const target = event.target instanceof HTMLElement ? event.target : null;

  return target?.closest<HTMLElement>(TREE_ROW_SELECTOR) ?? null;
}

function focusVimTree(row: HTMLElement, command: "first" | "last"): void {
  const count = vimAtoms.count.get();
  setVimCount("");
  const parsed = Number.parseInt(count, 10);

  if (Number.isNaN(parsed)) {
    focusTreeSibling(row, command === "first" ? 1 : -1);

    return;
  }

  focusTreeSibling(row, parsed);
}

function setupVimMode(
  stateRef: {
    current: { vimMode: boolean; pathname: string; overrides: Record<string, string | null> };
  },
  closeLayerRef: { current: () => void },
): () => void {
  let engine: VimEngine | null = null;
  let unregister: (() => void) | null = null;
  let hovered: HTMLElement | null = null;
  let pinTimer: Debouncer<[]> | null = null;

  const armPinTimer = (): void => {
    if (pinTimer === null) pinTimer = createPinTimer(() => setVimPinned(null));
    pinTimer.maybeExecute();
  };

  const cancelPinTimer = (): void => pinTimer?.cancel();

  const closeLayer = (): void => {
    cancelPinTimer();
    closeHints();
    setHintsLayerVisible(false);
    engine?.setState("idle");
    unregister?.();
    unregister = null;
  };

  const { handleActiveKey } = createHintHandlers({ closeLayer, armPinTimer });

  const scroll = (command: VimCommand): void => scrollVim(command, hovered);

  const openLayer = (): void =>
    openVimLayer({
      setEngineState: (state) => engine?.setState(state),
      setUnregister: (fn) => {
        unregister = fn;
      },
      closeLayer,
    });

  const trackPointer = (event: PointerEvent): void => {
    hovered = event.target instanceof HTMLElement ? event.target : null;
  };

  const scrollEdge = (edge: "top" | "middle" | "bottom"): void => scrollVimEdge(edge, hovered);

  const treeRowFromEvent = (event: KeyboardEvent): HTMLElement | null => treeRowFromVimEvent(event);

  const focusTreeIndex = (row: HTMLElement, command: "first" | "last"): void =>
    focusVimTree(row, command);

  engine = createVimEngine({
    isEnabled: () => stateRef.current.vimMode,
    isExcludedRoute: () => isKeyboardExcluded(stateRef.current.pathname),
    isOwner: (target) =>
      isInsideLayer(target, topLayerElement()) ||
      (target instanceof HTMLElement && target.closest(TREE_ROW_SELECTOR) !== null),
    shouldYield: (command, event) =>
      (command === "scroll.down" || command === "scroll.up") && treeRowFromEvent(event) !== null,
    resolveChord: (command) => {
      if (command === "first") return null;
      const id = getVimCommandKeybind(command);
      const row = resolveKeybinds(stateRef.current.overrides).find(
        (entry) => entry.entry.id === id,
      );

      return row?.activeChord ?? null;
    },
    onCommand: (command, event) => {
      if (command === "hints") {
        openLayer();

        return;
      }

      if (command === "first" || command === "last") {
        const row = treeRowFromEvent(event);

        if (row) {
          focusTreeIndex(row, command);

          return;
        }

        scrollEdge(command === "first" ? "top" : "bottom");

        return;
      }

      if (command === "scroll.down" || command === "scroll.up") {
        if (treeRowFromEvent(event)) return;
        scroll(command);

        return;
      }

      if (command === "edge.top") {
        scrollEdge("top");

        return;
      }

      if (command === "edge.middle") {
        scrollEdge("middle");

        return;
      }

      if (command === "edge.bottom") {
        scrollEdge("bottom");

        return;
      }

      scroll(command);
    },
    onActiveKey: (event) => handleActiveKey(event),
    onCount: (count) => setVimCount(count),
    getCount: () => vimAtoms.count.get(),
  });
  closeLayerRef.current = closeLayer;

  const blurOnEscape = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.defaultPrevented) return;

    const condition = !shouldBlurOnEscape(event.target, {
      hintsOpen: engine?.state() === "hints",
      topLayer: topLayerElement(),
    });

    if (condition) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    blurEditable(event.target);
  };

  engine.attach();
  window.addEventListener("pointerover", trackPointer, true);
  window.addEventListener("keydown", blurOnEscape, true);
  const dismissOnPointer = (): void => {
    if (engine?.state() !== "hints") return;
    closeLayer();
  };

  window.addEventListener("pointerdown", dismissOnPointer, true);
  window.addEventListener("contextmenu", dismissOnPointer, true);

  return () => {
    window.removeEventListener("pointerover", trackPointer, true);
    window.removeEventListener("keydown", blurOnEscape, true);
    window.removeEventListener("pointerdown", dismissOnPointer, true);
    window.removeEventListener("contextmenu", dismissOnPointer, true);
    unregister?.();
    engine?.detach();
    cancelPinTimer();
    closeHints();
    setHintsLayerVisible(false);
  };
}

function useLogicPart1() {
  const vimMode = useCell(settingsAtoms.vimMode);
  const overrides = useCell(settingsAtoms.keybindOverrides);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const stateRef = useRef<{
    vimMode: boolean;
    pathname: string;
    overrides: Record<string, string | null>;
  }>({ vimMode, pathname, overrides });
  const closeLayerRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    stateRef.current = { vimMode, pathname, overrides };
  }, [vimMode, pathname, overrides]);

  useEffect(() => {
    if (vimMode && !isKeyboardExcluded(pathname)) return;
    closeLayerRef.current();
  }, [vimMode, pathname]);

  const prevPathnameRef = useRef<string>(pathname);
  useEffect(() => {
    if (prevPathnameRef.current === pathname) return;
    prevPathnameRef.current = pathname;
    closeLayerRef.current();
  }, [pathname]);

  return { stateRef, closeLayerRef };
}
