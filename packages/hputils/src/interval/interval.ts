import { MAX_TIMEOUT_MS, normalizeWait } from "../shared/shared.ts";
import type { AnimationLoopTask, IntervalTask } from "../types/core/interval.d.ts";

/**
 * Starts a repeating timer.
 * @param task Work to invoke on each tick.
 * @param waitMs Delay between ticks in milliseconds, clamped to the supported range.
 * @param immediate Runs the task synchronously before registering the timer.
 * @returns A handle that cancels future ticks.
 * @throws The task can throw before registration when immediate is true.
 */
export function createInterval(task: () => void, waitMs: number, immediate = false): IntervalTask {
  const wait = Math.min(Math.max(0, normalizeWait(waitMs)), MAX_TIMEOUT_MS);
  if (immediate) task();
  const id = setInterval(task, wait);

  return { cancel: () => clearInterval(id) };
}

/** Runs `step` on every animation frame until cancelled. */
export function createAnimationLoop(step: (now: number) => void): AnimationLoopTask {
  let frame = 0;
  let cancelled = false;
  const tick = (now: number): void => {
    if (cancelled) return;
    step(now);
    if (!cancelled) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return {
    cancel: () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    },
  };
}
