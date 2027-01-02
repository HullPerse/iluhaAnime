import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { PackEventsCoalescer } from "@/lib/cards/pack.events.utils";
import type { PackPreparation } from "@/types/api/cards";

const progress = (overrides: Partial<PackPreparation> = {}): PackPreparation => ({
  prepared: 1,
  failed: 0,
  repaired: 0,
  unnotified: 0,
  ...overrides,
});

afterEach(() => {
  vi.useRealTimers();
});

describe("PackEventsCoalescer", () => {
  it("coalesces progress into one packs invalidation and flushes ownership once at terminal", () => {
    vi.useFakeTimers();
    const invalidatePacks = vi.fn();
    const invalidateOwnership = vi.fn();
    const coalescer = new PackEventsCoalescer({
      coalesceMs: 250,
      invalidatePacks,
      invalidateOwnership,
    });

    coalescer.progress(progress());
    coalescer.progress(progress({ prepared: 2, repaired: 1 }));
    expect(invalidatePacks).not.toHaveBeenCalled();
    expect(invalidateOwnership).not.toHaveBeenCalled();

    vi.advanceTimersByTime(250);
    expect(invalidatePacks).toHaveBeenCalledTimes(1);
    expect(invalidateOwnership).not.toHaveBeenCalled();

    coalescer.progress(progress({ prepared: 0, repaired: 0 }));
    expect(invalidatePacks).toHaveBeenCalledTimes(2);
    expect(invalidateOwnership).toHaveBeenCalledTimes(1);
  });

  it("coalesces an album metadata burst and flushes dirty state on finish", () => {
    vi.useFakeTimers();
    const invalidatePacks = vi.fn();
    const invalidateOwnership = vi.fn();
    const coalescer = new PackEventsCoalescer({
      coalesceMs: 250,
      invalidatePacks,
      invalidateOwnership,
    });

    coalescer.albumUpdated();
    coalescer.albumUpdated();
    vi.advanceTimersByTime(250);
    expect(invalidateOwnership).toHaveBeenCalledTimes(1);
    expect(invalidatePacks).not.toHaveBeenCalled();

    coalescer.progress(progress({ repaired: 3 }));
    coalescer.finish();
    coalescer.dispose();
    expect(invalidatePacks).toHaveBeenCalledTimes(1);
    expect(invalidateOwnership).toHaveBeenCalledTimes(2);
  });
});
