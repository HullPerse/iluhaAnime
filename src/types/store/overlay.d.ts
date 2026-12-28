import type { Cell } from "@/types/core/signal";
import type { OverlayEntry, OverlayStore } from "@/types/ui/overlay";

export type OverlayData = Omit<OverlayStore, "register" | "dismissTop">;

export interface OverlaySignalStore {
  atoms: { [K in keyof OverlayData]: Cell<OverlayData[K]> };
  register: (dismiss: OverlayEntry["dismiss"]) => () => void;
  dismissTop: () => boolean;
}
