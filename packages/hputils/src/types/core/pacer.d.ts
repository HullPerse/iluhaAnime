export type PacerWait = number | (() => number);
export type PacerEnabled = boolean | (() => boolean);
export type PacerMode = "timeout" | "raf";
export type PacerStatus = "disabled" | "idle" | "pending";

export interface PacerState {
  executionCount: number;
  isPending: boolean;
  status: PacerStatus;
}

export interface DebounceOptions extends ThrottleOptions {
  maxWait?: number;
}

export interface ThrottleOptions {
  wait: PacerWait;
  leading?: boolean;
  trailing?: boolean;
  enabled?: PacerEnabled;
  mode?: PacerMode;
  onExecute?: () => void;
}

export type PacerOptions = Required<Omit<ThrottleOptions, "onExecute">> &
  Pick<ThrottleOptions, "onExecute">;

export interface DebouncedValueOptions<T> extends DebounceOptions {
  equal?: (previous: T, next: T) => boolean;
}

export interface ThrottledValueOptions<T> extends ThrottleOptions {
  equal?: (previous: T, next: T) => boolean;
}

export interface PacedControls {
  cancel: () => void;
  flush: () => void;
  executionCount: number;
  isPending: boolean;
  status: PacerStatus;
}

export type PacedCallback<TArgs extends unknown[]> = ((...args: TArgs) => void) & {
  cancel: () => void;
  flush: () => void;
};
