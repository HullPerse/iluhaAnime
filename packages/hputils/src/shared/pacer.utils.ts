import { attemptSync } from "../attempt/attempt.ts";
import { createSimpleCell, resolveEnabled } from "./shared.ts";
import type { Cell } from "../types/core/signal.d.ts";
import type { PacerOptions, PacerState, ThrottleOptions } from "../types/core/pacer.d.ts";

export abstract class Pacer<TArgs extends unknown[]> {
  /** Observable scheduling state and count of successful executions. */
  readonly status: Cell<PacerState>;
  protected options: PacerOptions;
  #task: (...args: TArgs) => void;

  constructor(task: (...args: TArgs) => void, options: ThrottleOptions, leading: boolean) {
    this.#task = task;
    this.options = {
      wait: options.wait,
      leading: options.leading ?? leading,
      trailing: options.trailing ?? true,
      enabled: options.enabled ?? true,
      mode: options.mode ?? "timeout",
      onExecute: options.onExecute,
    };
    this.status = createSimpleCell<PacerState>({
      executionCount: 0,
      isPending: false,
      status: this.isEnabled() ? "idle" : "disabled",
    });
  }

  /** Reads the current enabled option, evaluating it when supplied as a callback. */
  isEnabled(): boolean {
    return resolveEnabled(this.options.enabled);
  }

  protected updateOptions(next: Partial<ThrottleOptions>): void {
    this.options = {
      wait: next.wait ?? this.options.wait,
      leading: next.leading ?? this.options.leading,
      trailing: next.trailing ?? this.options.trailing,
      enabled: next.enabled ?? this.options.enabled,
      mode: next.mode ?? this.options.mode,
      onExecute: next.onExecute ?? this.options.onExecute,
    };
  }

  protected sync(pending: boolean, executionCount = this.status.get().executionCount): void {
    let status: PacerState["status"] = "idle";
    if (!this.isEnabled()) status = "disabled";
    else if (pending) status = "pending";
    const current = this.status.get();
    const statusUnchanged =
      current.isPending === pending &&
      current.status === status &&
      current.executionCount === executionCount;
    if (statusUnchanged) return;
    this.status.set({ executionCount, isPending: pending, status });
  }

  protected execute(args: TArgs, isPending: () => boolean): void {
    const [, error] = attemptSync(() => {
      this.#task(...args);
      this.options.onExecute?.();
    });
    const [, statusError] = attemptSync(() => {
      const count = this.status.get().executionCount + (error === null ? 1 : 0);
      this.sync(isPending(), count);
    });
    if (error !== null) throw error;
    if (statusError !== null) throw statusError;
  }
}
