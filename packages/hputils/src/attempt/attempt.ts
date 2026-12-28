import { isError } from "../is/is.ts";
import { MAX_TIMEOUT_MS, scheduleTask } from "../shared/shared.ts";
import type { AttemptSequenceOptions, RetryOptions } from "../types/core/attempt.d.ts";

/** Converts any thrown value into an Error, keeping an existing Error as is. */
export function toError(value: unknown): Error {
  try {
    return isError(value) ? value : new Error(String(value));
  } catch {
    return new Error("Unable to describe thrown value");
  }
}

/** Invokes a callback while capturing only its failure. */
export function runSync(fn: () => void): Error | null {
  try {
    fn();

    return null;
  } catch (error) {
    return toError(error);
  }
}

/** Awaits a promise and returns `[value, null]` or `[null, error]`; never throws. */
export async function attempt<T>(promise: Promise<T>): Promise<[T, null] | [null, Error]> {
  try {
    return [await promise, null];
  } catch (error) {
    return [null, toError(error)];
  }
}

/**
 * Captures failures from a synchronous callback.
 * @param fn Work to invoke immediately.
 * @returns The result and null, or null and a normalized Error.
 * @example
 * const [value, failure] = attemptSync(() => JSON.parse(input));
 */
export function attemptSync<T>(fn: () => T): [T, null] | [null, Error] {
  try {
    return [fn(), null];
  } catch (error) {
    return [null, toError(error)];
  }
}

/**
 * Runs steps in order and stops at the first failure.
 * @param steps Work to await sequentially, including synchronous callbacks.
 * @param options Optional cleanup that always runs. A step error takes precedence over a cleanup error.
 * @returns The first failure, or null after all work and cleanup succeed.
 */
export async function attemptSequence(
  steps: readonly (() => unknown)[],
  options: AttemptSequenceOptions = {},
): Promise<Error | null> {
  let failure: Error | null = null;
  try {
    for (const step of steps) {
      await step();
    }
  } catch (error) {
    failure = toError(error);
  }
  try {
    await options.onFinally?.();
  } catch (error) {
    if (failure === null) failure = toError(error);
  }

  return failure;
}

/**
 * Shares one pending call and clears it after settlement. Synchronous failures
 * from the callback become rejected promises.
 * @param fn Work to start when no call is already pending.
 * @returns A callable with a pending() accessor that reads the active promise or null.
 * @example
 * const refresh = singleFlight(() => fetch("/session"));
 * await Promise.all([refresh(), refresh()]);
 */
export function singleFlight<T>(fn: () => Promise<T>) {
  let pending: Promise<T> | null = null;

  const run = (): Promise<T> => {
    return (pending ??= Promise.resolve()
      .then(fn)
      .finally(() => {
        pending = null;
      }));
  };

  return Object.assign(run, { pending: (): Promise<T> | null => pending });
}

/** Resolves to `fallback` when the promise rejects. */
export async function withFallback<T>(promise: Promise<T>, fallback: T): Promise<T> {
  const [data, error] = await attempt(promise);

  return error ? fallback : data;
}

const RETRY_DEFAULTS = { attempts: 3, delay: 200, backoff: 2 };

function runTask<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return fn();
  } catch (error) {
    return Promise.reject(isError(error) ? error : new Error(String(error)));
  }
}

function abortError(signal?: AbortSignal): Error {
  const reason: unknown = signal?.reason;
  if (isError(reason)) return reason;
  if (reason !== undefined && reason !== null) return reason as Error;

  return new Error("Aborted");
}

function waitForRetry(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (signal?.aborted) {
      resolve(true);

      return;
    }
    const task = scheduleTask("timeout", Math.min(Math.max(0, ms), MAX_TIMEOUT_MS), () => {
      signal?.removeEventListener("abort", onAbort);
      resolve(false);
    });

    function onAbort(): void {
      task.cancel();
      resolve(true);
    }

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Maps a rejection into the caller's error type. */
export async function attemptAs<T, E>(
  promise: Promise<T>,
  mapError: (error: unknown) => E,
): Promise<[T, null] | [null, E]> {
  try {
    return [await promise, null];
  } catch (error) {
    return [null, mapError(error)];
  }
}

/** Synchronous `attemptAs`. */
export function attemptAsSync<T, E>(
  fn: () => T,
  mapError: (error: unknown) => E,
): [T, null] | [null, E] {
  try {
    return [fn(), null];
  } catch (error) {
    return [null, mapError(error)];
  }
}

/**
 * Retries `fn` with exponential backoff.
 * Returns the last error after `attempts` tries, or as soon as `shouldRetry` says stop.
 * An aborted signal ends the loop before the next call.
 */
export async function attemptRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<[T, null] | [null, Error]> {
  const attempts = Math.max(1, Math.floor(options.attempts ?? RETRY_DEFAULTS.attempts));
  const backoff = Math.max(1, options.backoff ?? RETRY_DEFAULTS.backoff);
  const maxDelay = options.maxDelay ?? MAX_TIMEOUT_MS;
  const { signal, shouldRetry } = options;
  let delay = Math.max(0, options.delay ?? RETRY_DEFAULTS.delay);
  for (let attemptIndex = 1; ; attemptIndex += 1) {
    if (signal?.aborted) return [null, abortError(signal)];
    const [value, error] = await attempt(runTask(fn));
    if (error === null) return [value, null];
    if (attemptIndex >= attempts) return [null, error];
    if (shouldRetry !== undefined && !shouldRetry(error, attemptIndex)) return [null, error];
    if (await waitForRetry(delay, signal)) return [null, abortError(signal)];
    delay = Math.min(delay * backoff, maxDelay);
  }
}

/** Logs a background failure without throwing. */
export function reportBackgroundError(scope: string, error: unknown): void {
  console.warn(`background task failed: ${scope}`, error);
}
