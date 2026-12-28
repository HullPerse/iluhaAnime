import type { PacedControls } from "@/types/core/pacer";

import type { Debouncer } from "@hullperse/hp_utils/debounce";
import type { Throttler } from "@hullperse/hp_utils/throttle";
import type { Cell } from "@hullperse/hp_utils/types";

type PacerWait = number | (() => number);

type PacerEnabled = boolean | (() => boolean);

type PacerMode = "timeout" | "raf";

type PacerStatus = "disabled" | "idle" | "pending";

export interface DebounceOptions {
  wait: PacerWait;
  leading?: boolean;
  trailing?: boolean;
  maxWait?: number;
  enabled?: PacerEnabled;
  mode?: PacerMode;
  onExecute?: () => void;
}

export interface ThrottleOptions {
  wait: PacerWait;
  leading?: boolean;
  trailing?: boolean;
  enabled?: PacerEnabled;
  mode?: PacerMode;
  onExecute?: () => void;
}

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

export interface DebouncedValueScope<T> {
  box: {
    dirty: boolean;
    equal: (previous: T, next: T) => boolean;
    initial: T | undefined;
    latest: T | undefined;
    options: DebounceOptions;
  };
  committed: Cell<{ current: T } | null>;
  engine: Debouncer<[T]>;
}

export interface ThrottledValueScope<T> {
  box: {
    dirty: boolean;
    equal: (previous: T, next: T) => boolean;
    initial: T | undefined;
    latest: T | undefined;
    options: ThrottleOptions;
  };
  committed: Cell<{ current: T } | null>;
  engine: Throttler<[T]>;
}

export interface PacerSnapshot {
  executionCount: number;
  isPending: boolean;
  status: PacedControls["status"];
}

export interface TaskBox<TArgs extends unknown[]> {
  current: ((...args: TArgs) => void) | undefined;
}
