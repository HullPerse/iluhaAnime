import { attempt, attemptRetry, attemptSync, toError } from "../attempt/attempt.ts";
import { normalizeWait, scheduleTask } from "../shared/shared.ts";
import type { RetryOptions } from "../types/core/attempt.d.ts";
import type { ResourceUse, Result, TapHandlers } from "../types/core/result.d.ts";
import type { ScheduledTask } from "../types/core/shared.d.ts";

/** Wraps a value into a successful Result. */
export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

/** Wraps an error into a failed Result. */
export function err(error: unknown): Result<never> {
  return { ok: false, error: toError(error) };
}

/** Awaits a promise and returns a Result instead of throwing. */
export async function attemptResult<T>(promise: Promise<T>): Promise<Result<T>> {
  const [value, error] = await attempt(promise);

  return error === null ? ok(value) : err(error);
}

/** Runs a synchronous function and returns a Result instead of throwing. */
export function attemptResultSync<T>(fn: () => T): Result<T> {
  const [value, error] = attemptSync(fn);

  return error === null ? ok(value) : err(error);
}

function toResult<T>(outcome: [T, null] | [null, Error]): Result<T> {
  const [value, error] = outcome;

  return error === null ? ok(value) : err(error);
}

/** Maps the success value; a failure passes through untouched. */
export function map<T, U>(result: Result<T>, fn: (value: T) => U): Result<U> {
  return result.ok ? ok(fn(result.value)) : result;
}

/** Maps the error side; a success passes through untouched. */
export function mapError<T, E, F>(result: Result<T, E>, fn: (error: E) => F): Result<T, F> {
  return result.ok ? result : { ok: false, error: fn(result.error) };
}

/** Chains a Result-returning function, catching its throws into a Result. */
export async function andThen<T, U>(
  result: Result<T>,
  fn: (value: T) => Result<U> | Promise<Result<U>>,
): Promise<Result<U>> {
  if (!result.ok) return result;
  const [value, error] = await attempt(Promise.resolve().then(() => fn(result.value)));

  return error === null ? value : err(error);
}

/** Returns the success value or `fallback` for a failure. */
export function unwrapOr<T>(result: Result<T>, fallback: T): T {
  return result.ok ? result.value : fallback;
}

/** Observes a Result without changing it. */
export function tap<T, E>(result: Result<T, E>, handlers: TapHandlers<T, E>): Result<T, E> {
  if (result.ok) handlers.onSuccess?.(result.value);
  else handlers.onFailure?.(result.error);

  return result;
}

/** Retries `fn` and wraps the last outcome into a Result. */
export async function retry<T>(fn: () => Promise<T>, options?: RetryOptions): Promise<Result<T>> {
  return toResult(await attemptRetry(fn, options));
}

const TIMEOUT_MARK = Symbol("result.withTimeout");

/**
 * Races a promise against a timeout and returns a Result.
 * The losing promise keeps running; cancel the work itself with an AbortSignal.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message?: string,
): Promise<Result<T>> {
  const timeout = normalizeWait(ms);
  let timer: ScheduledTask | undefined;
  const expired = new Promise<typeof TIMEOUT_MARK>((resolve) => {
    timer = scheduleTask("timeout", timeout, () => resolve(TIMEOUT_MARK));
  });
  const outcome = await Promise.race([attempt(promise), expired]);
  timer?.cancel();
  if (outcome === TIMEOUT_MARK) {
    return err(new Error(message ?? `Timed out after ${timeout}ms`));
  }

  return toResult(outcome);
}

function runResourceUse<T, R>(steps: ResourceUse<T, R>, resource: T): Promise<Result<R>> {
  return attemptResult((async () => steps.use(resource))()).then((used): Promise<Result<R>> => {
    const settle = (releaseError: Error | null): Result<R> => {
      if (!used.ok) return used;

      return releaseError === null ? used : err(releaseError);
    };

    return releaseQuietly(steps, resource).then(settle);
  });
}

function releaseQuietly<T>(steps: ResourceUse<T, unknown>, resource: T): Promise<Error | null> {
  return attempt((async () => steps.release(resource))()).then(([, error]) => error);
}

/** Acquires a resource, uses it, and releases it even when use fails. */
export async function withResource<T, R>(steps: ResourceUse<T, R>): Promise<Result<R>> {
  const resource = await attemptResult((async () => steps.acquire())());
  if (!resource.ok) return resource;

  return runResourceUse(steps, resource.value);
}

/** Runs `task` over items with a concurrency limit and settles every item. */
export async function attemptAllLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R> | R,
): Promise<Result<R>[]> {
  const results: Result<R>[] = [];
  let cursor = 0;
  const workers = Math.min(Math.max(1, Math.floor(limit)), Math.max(items.length, 1));
  const run = async (): Promise<void> => {
    for (;;) {
      if (cursor >= items.length) return;
      const index = cursor;
      cursor += 1;
      results[index] = await attemptResult((async () => task(items[index], index))());
    }
  };
  await Promise.all(Array.from({ length: workers }, () => run()));

  return results;
}
