import { Pacer } from "../shared/pacer.utils.ts";
import { normalizeWait, scheduleTask } from "../shared/shared.ts";
import type { ThrottleOptions } from "../types/core/pacer.d.ts";
import type { ScheduledTask } from "../types/core/shared.d.ts";

export class Throttler<TArgs extends unknown[]> extends Pacer<TArgs> {
  #timer: ScheduledTask | null = null;
  #lastArgs: TArgs | undefined;
  #lastExec: number | null = null;

  constructor(task: (...args: TArgs) => void, options: ThrottleOptions) {
    super(task, options, true);
  }

  setOptions(next: Partial<ThrottleOptions>): void {
    this.updateOptions(next);
    if (!this.isEnabled()) this.cancel();
    else this.sync(this.#timer !== null);
  }

  maybeExecute(...args: TArgs): void {
    if (!this.isEnabled()) {
      this.cancel();

      return;
    }
    const now = Date.now();
    const wait = normalizeWait(this.options.wait);
    if (this.options.leading && (this.#lastExec === null || now - this.#lastExec >= wait)) {
      this.#invoke(args, now);

      return;
    }
    if (!this.options.trailing) return;
    if (this.#timer !== null) {
      this.#lastArgs = args;

      return;
    }
    const elapsed = this.#lastExec === null ? 0 : now - this.#lastExec;
    this.#timer = scheduleTask(this.options.mode, Math.max(0, wait - elapsed), () => this.flush());
    this.#lastArgs = args;
    this.sync(true);
  }

  cancel(): void {
    this.#clear();
    this.sync(false);
  }

  flush(): void {
    const args = this.#lastArgs;
    if (args !== undefined && this.isEnabled()) this.#invoke(args, Date.now());
    else this.cancel();
  }

  reset(): void {
    this.#clear();
    this.#lastExec = null;
    this.sync(false, 0);
  }

  #clear(): void {
    this.#timer?.cancel();
    this.#timer = null;
    this.#lastArgs = undefined;
  }

  #invoke(args: TArgs, now: number): void {
    this.#clear();
    this.#lastExec = now;
    this.execute(args, () => this.#timer !== null);
  }
}

/** Wraps a function in a leading-edge throttler. */
export function throttle<TArgs extends unknown[]>(
  task: (...args: TArgs) => void,
  options: ThrottleOptions
): (...args: TArgs) => void {
  const pacer = new Throttler(task, options);

  return (...args: TArgs) => pacer.maybeExecute(...args);
}
