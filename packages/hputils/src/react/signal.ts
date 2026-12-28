import { useSyncExternalStore } from "react";
import { useSyncExternalStoreWithSelector } from "use-sync-external-store/with-selector.js";

import type { Readable } from "../types/core/signal.d.ts";

/**
 * Subscribes React to a readable snapshot and releases the subscription on unmount.
 * @param handle Cell or derived value whose snapshot stays stable between changes.
 * @returns The current snapshot, including during server rendering.
 */
export function useCell<T>(handle: Readable<T>): T {
  return useSyncExternalStore<T>(handle.subscribe, handle.get, handle.get);
}

/** Alias of useCell for derived snapshots. */
export const useDerived = useCell;

/** Subscribes React to a selected projection, preserving equal snapshots between updates. */
export function useSelector<T, Value>(
  handle: Readable<T>,
  selector: (value: T) => Value,
  equals: (previous: Value, next: Value) => boolean = Object.is,
): Value {
  return useSyncExternalStoreWithSelector(
    handle.subscribe,
    handle.get,
    handle.get,
    selector,
    equals,
  );
}
