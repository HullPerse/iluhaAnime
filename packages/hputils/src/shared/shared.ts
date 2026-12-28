import { isArray, isFiniteNumber, isFunction, isNaN } from "../is/is.ts";
import type { PacerEnabled, PacerMode, PacerWait } from "../types/core/pacer.d.ts";
import type { ScheduledTask, SleepTask } from "../types/core/shared.d.ts";
import type { Cell } from "../types/core/signal.d.ts";
import { createCell, createSubscribers, notify, subscribe } from "../signal/cell.utils.ts";

declare function requestAnimationFrame(callback: (time: number) => void): number;
declare function cancelAnimationFrame(id: number): void;

/** Highest delay both timers and browsers accept without overflow. */
export const MAX_TIMEOUT_MS = 2_147_483_647;

/** Returns the first array element or the scalar itself; empty arrays yield undefined. */
export function firstOrValue<T extends string | number | boolean>(
  value: T | readonly T[],
): T | undefined {
  return isArray(value) ? value[0] : value;
}

/** Wraps a scalar in an array or returns the original array, preserving its mutability. */
export function toArray<T extends string | number | boolean>(value: T | T[]): T[];
export function toArray<T extends string | number | boolean>(value: T | readonly T[]): readonly T[];
export function toArray<T extends string | number | boolean>(
  value: T | readonly T[],
): readonly T[] {
  return isArray(value) ? value : [value];
}

/** Resolves a scalar or calls a zero-argument supplier once. */
export function resolveValue<T extends string | number | boolean>(value: T | (() => T)): T {
  return isFunction(value) ? value() : value;
}

/** Resolves a dynamic delay once and rounds down to whole milliseconds. Nonpositive values and NaN become zero. Positive infinity becomes MAX_TIMEOUT_MS. Finite positive values remain uncapped. */
export function normalizeWait(wait: PacerWait): number {
  const raw = resolveValue(wait);
  if (isNaN(raw) || raw <= 0) return 0;
  if (!isFiniteNumber(raw)) return MAX_TIMEOUT_MS;

  return Math.floor(raw);
}

/** Normalizes a positive finite deadline to whole milliseconds, with a minimum of one. Invalid or absent deadlines return undefined. */
export function normalizeMaxWait(value: number | undefined): number | undefined {
  if (value === undefined || isNaN(value) || value <= 0) return undefined;
  if (!isFiniteNumber(value)) return undefined;

  return Math.max(1, Math.floor(value));
}

/** Evaluates the enabled flag or supplier. Omission enables the task. */
export function resolveEnabled(enabled: PacerEnabled | undefined): boolean {
  if (enabled === undefined) return true;

  return resolveValue(enabled);
}

let nextSimpleCellId = 1;

/**
 * Creates an independent cell for state that needs subscriptions without a derived graph.
 * @param initial Snapshot exposed until the first write.
 * @returns A cell whose writes notify subscribers synchronously.
 * @example
 * const online = createSimpleCell(false);
 * const unsubscribe = online.subscribe(() => render(online.get()));
 */
export function createSimpleCell<T>(initial: T): Cell<T> {
  const subs = createSubscribers();

  return createCell(
    nextSimpleCellId++,
    initial,
    () => {
      const error = notify(subs);
      if (error !== null) throw error;
    },
    (fn) => subscribe(subs, fn),
  );
}

/**
 * Schedules a single invocation after a minimum wait.
 * @param mode Use raf to align with animation frames, with a timer fallback outside the browser.
 * @param waitMs Delay clamped to the supported timer range. NaN schedules with zero delay.
 * @param run Work to invoke once unless cancelled.
 * @returns A handle for cancelling the pending invocation.
 */
export function scheduleTask(mode: PacerMode, waitMs: number, run: () => void): ScheduledTask {
  const wait = isNaN(waitMs) ? 0 : Math.min(Math.max(0, waitMs), MAX_TIMEOUT_MS);
  const useFrame =
    mode === "raf" &&
    typeof requestAnimationFrame === "function" &&
    typeof cancelAnimationFrame === "function";
  if (!useFrame) {
    const id = setTimeout(run, wait);

    return { cancel: () => clearTimeout(id) };
  }
  const start = Date.now();
  let frame = 0;
  let cancelled = false;
  const tick = (): void => {
    if (cancelled) return;
    if (Date.now() - start >= wait) {
      run();

      return;
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return {
    cancel: () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    },
  };
}

/** Resolves after `waitMs`; `cancel()` resolves `done` immediately without reporting why. */
export function sleep(waitMs: number): SleepTask {
  let settle: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    settle = resolve;
  });
  const task = scheduleTask("timeout", waitMs, settle);

  return {
    done,
    cancel: () => {
      task.cancel();
      settle();
    },
  };
}
