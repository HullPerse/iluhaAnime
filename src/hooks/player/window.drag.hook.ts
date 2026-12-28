import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useRef, type MouseEvent as ReactMouseEvent } from "react";

import { shouldStartWindowDrag, startsOnPlayerControl } from "@/lib/player/player.drag.utils";
import { withFallback } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import type { WindowDragHandlers } from "@/types/player/player.window.drag";

export function useWindowDrag(enabled: boolean): WindowDragHandlers {
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const draggedRef = useRef<boolean>(false);

  const handleMouseDown = useCallback<(event: ReactMouseEvent<HTMLElement>) => void>(
    (event: ReactMouseEvent<HTMLElement>) => {
      draggedRef.current = false;

      if (!enabled) return;

      if (event.button !== 0) return;

      if (startsOnPlayerControl(event.target)) return;
      originRef.current = { x: event.clientX, y: event.clientY };
    },
    [enabled],
  );

  const handleMouseMove = useCallback<(event: ReactMouseEvent<HTMLElement>) => void>(
    (event: ReactMouseEvent<HTMLElement>) => {
      const origin = originRef.current;

      if (!origin) return;

      if (!shouldStartWindowDrag(origin.x, origin.y, event.clientX, event.clientY)) return;
      originRef.current = null;
      draggedRef.current = true;
      ignore(withFallback(getCurrentWindow().startDragging(), undefined));
    },
    [],
  );

  const handleMouseUp = useCallback<() => void>(() => {
    originRef.current = null;
  }, []);

  const consumeDrag = useCallback<() => boolean>((): boolean => {
    if (!draggedRef.current) return false;
    draggedRef.current = false;

    return true;
  }, []);

  return {
    onMouseDown: handleMouseDown,
    onMouseMove: handleMouseMove,
    onMouseUp: handleMouseUp,
    consumeDrag,
  };
}
