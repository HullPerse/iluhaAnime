import { listen, type Event, type EventName } from "@tauri-apps/api/event";
import { useEffect, useRef } from "react";

import { reportBackgroundError } from "@hullperse/hp_utils/attempt";

export function useTauriEvent<T>(
  event: EventName,
  handler: (event: Event<T>) => void,
  options?: {
    enabled?: boolean;
    errorTag?: string;
  },
): void {
  const handlerRef = useRef<(event: Event<T>) => void>(handler);

  useEffect(() => {
    handlerRef.current = handler;
  });

  const { enabled = true, errorTag } = options ?? {};

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let disposed = false;
    let unlisten: (() => void) | undefined;

    listen<T>(event, (received) => {
      if (!disposed) handlerRef.current(received);
    })
      .then((unlistenFn) => {
        if (disposed) {
          unlistenFn();

          return;
        }

        unlisten = unlistenFn;

        return null;
      })
      .catch((error) => {
        reportBackgroundError(`${errorTag ?? event}.listen`, error);
      });

    return () => {
      disposed = true;

      if (unlisten) {
        unlisten();
      }
    };
  }, [event, enabled, errorTag]);
}
