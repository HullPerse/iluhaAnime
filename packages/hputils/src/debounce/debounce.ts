import { Pacer } from "../shared/pacer.utils.ts";
import { normalizeMaxWait, normalizeWait, scheduleTask } from "../shared/shared.ts";
import type { DebounceOptions } from "../types/core/pacer.d.ts";
import type { ScheduledTask } from "../types/core/shared.d.ts";

/** Coalesces calls within a quiet period. Defaults to a trailing invocation with the latest arguments. */
export class Debouncer<TArgs extends unknown[]> extends Pacer<TArgs> {
  #maxWait: number | undefined;
  #timer: ScheduledTask | null = null;
  #maxTimer: ScheduledTask | null = null;
  #lastArgs: TArgs | undefined;
  #windowStart = 0;

  /**
   * Creates a debounce window for a callback.
   * @param task Work to invoke on a configured edge.
   * @param options Delay, edge behavior and optional maximum wait.
   */
  constructor(task: (...args: TArgs) => void, options: DebounceOptions) {
    super(task, options, false);
    this.#maxWait = normalizeMaxWait(options.maxWait);
  }

  /** Applies changed options and cancels pending work if disabled. */
  setOptions(next: Partial<DebounceOptions>): void {
    this.updateOptions(next);
    if ("maxWait" in next) this.#maxWait = normalizeMaxWait(next.maxWait);
    if (!this.isEnabled()) this.cancel();
    else this.sync(this.#timer !== null);
  }

  /**
   * Restarts the quiet period and records the latest trailing arguments.
   * @throws Callback errors when a leading invocation runs synchronously.
   */
  maybeExecute(...args: TArgs): void {
    if (!this.isEnabled()) {
      this.cancel();

      return;
    }
    const startsWindow = this.#timer === null;
    const timer = scheduleTask(this.options.mode, normalizeWait(this.options.wait), this.#settle);
    if (startsWindow) this.#windowStart = Date.now();
    const leading = startsWindow && this.options.leading;
    if (!leading && this.options.trailing) this.#lastArgs = args;
    this.#timer?.cancel();
    this.#timer = timer;
    if (leading) {
      this.execute(args, () => this.#timer !== null);

      return;
    }
    if (this.#lastArgs !== undefined) this.#armMaxTimer();
    this.sync(true);
  }

  /** Drops queued work and ends the quiet period while keeping the execution count. */
  cancel(): void {
    this.#clear();
    this.sync(false);
  }

  /**
   * Ends the quiet period and immediately runs pending trailing work if enabled.
   * @throws Errors from the synchronous invocation.
   */
  flush(): void {
    this.#settle();
  }

  /** Cancels pending work and resets the execution count. */
  reset(): void {
    this.#clear();
    this.sync(false, 0);
  }

  #clear(): void {
    this.#timer?.cancel();
    this.#timer = null;
    this.#maxTimer?.cancel();
    this.#maxTimer = null;
    this.#lastArgs = undefined;
  }

  #armMaxTimer(): void {
    if (this.#maxWait === undefined || this.#maxTimer !== null) return;
    const delay = Math.max(0, this.#windowStart + this.#maxWait - Date.now());
    this.#maxTimer = scheduleTask("timeout", delay, this.#settle);
  }

  #settle = (): void => {
    const args = this.#lastArgs;
    this.#clear();
    if (args !== undefined && this.isEnabled()) this.execute(args, () => this.#timer !== null);
    else this.sync(false);
  };
}

/** Wraps a function in a trailing debouncer. */
export function debounce<TArgs extends unknown[]>(
  task: (...args: TArgs) => void,
  options: DebounceOptions,
): (...args: TArgs) => void {
  const pacer = new Debouncer(task, options);

  return (...args: TArgs) => pacer.maybeExecute(...args);
}
