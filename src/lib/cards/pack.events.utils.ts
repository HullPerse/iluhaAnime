import { scheduleTask } from "@hullperse/hp_utils/shared";

import type { PackPreparation } from "@/types/api/cards";

/**
 * Coalesces card pack and ownership events into bounded invalidations.
 * Progress events invalidate packs only; ownership scopes flush once on a
 * terminal progress event, prepare completion, error, or disposal.
 */
export class PackEventsCoalescer {
  #packsDirty = false;
  #ownershipDirty = false;
  #packsTimer: ReturnType<typeof scheduleTask> | undefined;
  #ownershipTimer: ReturnType<typeof scheduleTask> | undefined;
  readonly #coalesceMs: number;
  readonly #invalidatePacks: () => void;
  readonly #invalidateOwnership: () => void;

  constructor({
    coalesceMs,
    invalidatePacks,
    invalidateOwnership,
  }: {
    coalesceMs: number;
    invalidatePacks: () => void;
    invalidateOwnership: () => void;
  }) {
    this.#coalesceMs = coalesceMs;
    this.#invalidatePacks = invalidatePacks;
    this.#invalidateOwnership = invalidateOwnership;
  }

  progress(progress: PackPreparation | null): void {
    this.#packsDirty = true;
    if (progress === null || progress.prepared > 0 || progress.repaired > 0) {
      this.#ownershipDirty = true;
    }

    if (progress !== null && progress.prepared === 0) {
      this.finish();

      return;
    }

    this.#schedulePacks();
  }

  repair(hasRepair: boolean): void {
    if (hasRepair) this.#ownershipDirty = true;
  }

  albumUpdated(): void {
    this.#ownershipDirty = true;

    if (this.#ownershipTimer !== undefined) return;
    this.#ownershipTimer = scheduleTask("timeout", this.#coalesceMs, () => {
      this.#ownershipTimer = undefined;
      this.#flushOwnership();
    });
  }

  finish(): void {
    this.#cancelPacks();
    this.#flushPacks();
    this.#cancelOwnership();
    this.#flushOwnership();
  }

  dispose(): void {
    this.finish();
  }

  #schedulePacks(): void {
    if (this.#packsTimer !== undefined) return;
    this.#packsTimer = scheduleTask("timeout", this.#coalesceMs, () => {
      this.#packsTimer = undefined;
      this.#flushPacks();
    });
  }

  #cancelPacks(): void {
    this.#packsTimer?.cancel();
    this.#packsTimer = undefined;
  }

  #cancelOwnership(): void {
    this.#ownershipTimer?.cancel();
    this.#ownershipTimer = undefined;
  }

  #flushPacks(): void {
    if (!this.#packsDirty) return;
    this.#packsDirty = false;
    this.#invalidatePacks();
  }

  #flushOwnership(): void {
    if (!this.#ownershipDirty) return;
    this.#ownershipDirty = false;
    this.#invalidateOwnership();
  }
}
