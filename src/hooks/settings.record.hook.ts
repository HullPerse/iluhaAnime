import type { RecordCell } from "@/types/core/settings.record";
import { useCallback, useSyncExternalStore } from "react";

export function useRecordValue<T>(cell: RecordCell<T>, key: string): T | undefined {
  const subscribe = useCallback<(onStoreChange: () => void) => () => void>(
    (onStoreChange: () => void) => {
      let current = cell.get()[key];

      return cell.subscribe(() => {
        const next = cell.get()[key];

        if (Object.is(next, current)) return;
        current = next;
        onStoreChange();
      });
    },
    [cell, key],
  );
  const getSnapshot = useCallback<() => T>(() => cell.get()[key], [cell, key]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
