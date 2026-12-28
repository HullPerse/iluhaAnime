import type { Cell, DebounceOptions, PacerState, ThrottleOptions } from "@hullperse/hp_utils/types";

import type { Debouncer } from "@hullperse/hp_utils/debounce";
import type { Throttler } from "@hullperse/hp_utils/throttle";

export type {
  DebounceOptions,
  DebouncedValueOptions,
  PacedCallback,
  PacedControls,
  PacerEnabled,
  PacerMode,
  PacerState,
  PacerStatus,
  PacerWait,
  ThrottleOptions,
  ThrottledValueOptions,
} from "@hullperse/hp_utils/types";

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

export type PacerSnapshot = PacerState;

export interface TaskBox<TArgs extends unknown[]> {
  current: ((...args: TArgs) => void) | undefined;
}
