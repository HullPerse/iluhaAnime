import { useSyncExternalStore } from "react";

import type { Readable } from "../types/core/signal.d.ts";

export function useCell<T>(handle: Readable<T>): T {
  return useSyncExternalStore<T>(handle.subscribe, handle.get, handle.get);
}

export const useDerived = useCell;
