import { useCell } from "@hullperse/hp_utils/react";
import { createSimpleCell } from "@hullperse/hp_utils/shared";
import { hashKey, useQueryClient } from "@tanstack/react-query";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { OptimisticMutationOptions } from "@/types/core/optimistic";
import type {
  OptimisticController,
  OptimisticControllerPool,
  OptimisticMutationCache,
  OptimisticMutationStatus,
} from "@hullperse/hp_utils/optimistic";

const idleStatus = createSimpleCell<OptimisticMutationStatus>({
  pendingKeys: new Set<string>(),
  error: null,
});
const noop = () => {};
const idleActions = {
  change: noop,
  flush: noop,
  resetError: noop,
};

function createCache<Data extends object>(
  client: QueryClient,
  queryKey: QueryKey,
): OptimisticMutationCache<Data> {
  return {
    read: () => client.getQueryData<Data>(queryKey),
    cancel: () => {
      void client.cancelQueries({ queryKey, exact: true });
    },
    write: (data) => {
      client.setQueryData<Data>(queryKey, data);
    },
    invalidate: () => {
      void client.invalidateQueries({ queryKey, exact: true });
    },
  };
}

function waitForControllerIdle<Data extends object, Change extends object>(
  controller: OptimisticController<Data, Change> | null,
): Promise<void> {
  if (!controller || controller.status.get().pendingKeys.size === 0) return Promise.resolve();

  return new Promise<void>((resolve) => {
    const check = () => {
      if (controller.status.get().pendingKeys.size > 0) return;
      unsubscribe();
      resolve();
    };
    const unsubscribe = controller.status.subscribe(check);

    check();
  });
}

export function useOptimisticSave<Data extends object, Change extends object>(
  options: OptimisticMutationOptions<Data, Change>,
  pool: OptimisticControllerPool<Data, Change>,
) {
  const client = useQueryClient();
  const key = hashKey(options.queryKey);
  const latestOptions = useRef<OptimisticMutationOptions<Data, Change>>(options);
  const subscribe = useCallback<(notify: () => void) => () => void>(
    (notify) => {
      const current = latestOptions.current;
      const lease = pool.acquire(
        client,
        key,
        current,
        current.cache ?? createCache<Data>(client, current.queryKey),
      );
      notify();

      return lease.release;
    },
    [client, key, pool],
  );

  const getSnapshot = useCallback<() => OptimisticController<Data, Change> | null>(
    () => pool.get(client, key),
    [client, key, pool],
  );

  const controller = useSyncExternalStore<OptimisticController<Data, Change> | null>(
    subscribe,
    getSnapshot,
  );

  useLayoutEffect(() => {
    latestOptions.current = options;
    if (controller) controller.setOptions(options);
  }, [controller, options]);

  const status = useCell(controller ? controller.status : idleStatus);

  const { change, flush, resetError } = controller ?? idleActions;
  const waitForIdle = useCallback<() => Promise<void>>(
    () => waitForControllerIdle(controller),
    [controller],
  );

  return { ...status, change, flush, resetError, waitForIdle };
}
