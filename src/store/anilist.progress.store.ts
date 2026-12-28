import { createSignalStore } from "@hullperse/hp_utils/signal";
import type { Cell } from "@/types/core/signal";
import type { AnilistProgOverride } from "@/types/anilist/anilist.progress";

const store = createSignalStore();
const cells = new Map<number, Cell<AnilistProgOverride | null>>();

function cellFor(mediaId: number): Cell<AnilistProgOverride | null> {
  const existing = cells.get(mediaId);

  if (existing) return existing;
  const created = store.cell<AnilistProgOverride | null>(null);
  cells.set(mediaId, created);

  return created;
}

export const anilistProgOverride = {
  cellFor,
  get: (mediaId: number): AnilistProgOverride | null => cells.get(mediaId)?.get() ?? null,
  set: (mediaId: number, progress: number, status: string | null = null): void =>
    cellFor(mediaId).set({ progress, status }),
  clear: (mediaId: number): void => cellFor(mediaId).set(null),
  reset: (): void => {
    for (const cell of cells.values()) cell.set(null);
  },
};
