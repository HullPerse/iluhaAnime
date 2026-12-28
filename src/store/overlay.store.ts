import type { OverlaySignalStore } from "@/types/store/overlay";
import { subscribeHotkeys } from "@/lib/core/hotkeys/registry.hotkeys.utils";
import { createSignalStore } from "@hullperse/hp_utils/signal";
import type { OverlayEntry } from "@/types/ui/overlay";

let nextOverlayId = 1;

function topOverlay(entries: readonly OverlayEntry[]): OverlayEntry | null {
  return entries.at(-1) ?? null;
}

function createOverSigStore(): OverlaySignalStore {
  const store = createSignalStore();
  const entries = store.atom<OverlayEntry[]>("entries", []);

  function handleEscapeDismiss(event: KeyboardEvent): void {
    const top = topOverlay(entries.get());

    if (!top?.dismiss) return;

    event.preventDefault();
    event.stopPropagation();
    top.dismiss();
  }

  let unsubscribeEscape: (() => void) | null = null;

  return {
    atoms: { entries },
    register: (dismiss) => {
      const entry: OverlayEntry = { id: nextOverlayId++, dismiss };
      entries.set([...entries.get(), entry]);

      if (typeof window !== "undefined" && entries.get().length === 1) {
        unsubscribeEscape = subscribeHotkeys(window, {
          defs: [{ id: "dismiss-top", chord: "Escape", repeat: "once" }],
          capture: true,
          onAction: (_id, event) => handleEscapeDismiss(event),
        });
      }

      return () => {
        entries.set(entries.get().filter((item) => item.id !== entry.id));

        if (typeof window !== "undefined" && entries.get().length === 0) {
          unsubscribeEscape?.();
          unsubscribeEscape = null;
        }
      };
    },
    dismissTop: () => {
      const top = topOverlay(entries.get());

      if (!top?.dismiss) return false;
      top.dismiss();

      return true;
    },
  };
}

const overlays = createOverSigStore();

export const overlayAtoms = overlays.atoms;
export const registerOverlay = overlays.register;
export const dismissTopOverlay = overlays.dismissTop;
