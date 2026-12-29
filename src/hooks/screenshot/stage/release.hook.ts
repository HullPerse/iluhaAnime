import type { PointerEvent as ReactPointerEvent } from "react";

import { STAGE_LEFT_BUTTON, STAGE_RIGHT_BUTTON } from "@/config/graphics/screenshot.config";
import type { StageReleaseOptions } from "@/types/ui/screenshot/stage";

export function useStagePointerUp({
  dragRef,
  panRef,
  setGuides,
  setHoverText,
  surfaceRef,
  draftRef,
  setCurrentDraft,
  finishDrag,
}: StageReleaseOptions) {
  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.type === "pointercancel") {
      dragRef.current = null;
      panRef.current = null;
      setGuides([]);
      setHoverText(false);
      surfaceRef.current?.releasePointerCapture?.(event.pointerId);
      const cancelled = draftRef.current;

      if (cancelled) setCurrentDraft(null);

      return;
    }

    const button = event.button ?? STAGE_LEFT_BUTTON;

    if (button === STAGE_RIGHT_BUTTON) {
      if (!panRef.current) return;
      panRef.current = null;

      if (!dragRef.current) {
        setHoverText(false);
        surfaceRef.current?.releasePointerCapture?.(event.pointerId);
      }

      return;
    }

    if (button !== STAGE_LEFT_BUTTON) return;
    const drag = dragRef.current;

    if (!drag) return;
    dragRef.current = null;
    setGuides([]);
    setHoverText(false);

    if (!panRef.current) {
      surfaceRef.current?.releasePointerCapture?.(event.pointerId);
    }

    finishDrag(drag);
  };

  return { handlePointerUp };
}
