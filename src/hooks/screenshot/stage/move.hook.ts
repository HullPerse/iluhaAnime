import type { PointerEvent as ReactPointerEvent } from "react";

import { CROP_MIN_SIZE, TEXT_HIT_PADDING } from "@/config/graphics/screenshot.config";
import { hitTestText } from "@/lib/core/graphics/annotation.utils";
import {
  isInsidePicture,
  resizeCrop,
  snapThresholdForScale,
  startCrop,
} from "@/lib/core/graphics/crop.utils";
import type { CropHandle, CropPan } from "@/types/core/screenshot";
import type { DragState } from "@/types/core/stage.screenshot";
import type { StageMoveOptions } from "@/types/ui/screenshot/stage";

export function useStagePointerMove({
  toSourceWithPan,
  bounds,
  setGuides,
  onCropChange,
  view,
  panRef,
  dragRef,
  scale,
  nextPanFor,
  onScaleChange,
  tool,
  toSource,
  items,
  setHoverText,
  hoverText,
  extendStroke,
  dragText,
}: StageMoveOptions) {
  const dragCrop = (
    drag: DragState,
    handle: CropHandle | "start",
    event: ReactPointerEvent<HTMLDivElement>,
    snapThreshold: number,
    pan: CropPan,
  ) => {
    if (handle === "start") {
      const snap = startCrop(
        drag.anchor,
        toSourceWithPan(event.clientX, event.clientY, pan),
        bounds,
        {
          snapThreshold,
          square: event.shiftKey,
        },
      );
      const usable = snap.rect.width >= CROP_MIN_SIZE && snap.rect.height >= CROP_MIN_SIZE;
      setGuides(usable ? snap.guides : []);
      onCropChange(usable ? snap.rect : null);

      return;
    }

    if (!drag.start) return;
    const scaleValue = view.scale > 0 ? view.scale : 1;
    const dx = (event.clientX - drag.pointerX - (pan.x - drag.panStart.x)) / scaleValue;
    const dy = (event.clientY - drag.pointerY - (pan.y - drag.panStart.y)) / scaleValue;
    const ratio =
      event.shiftKey && handle !== "move" && drag.start.height > 0
        ? drag.start.width / drag.start.height
        : null;
    const snap = resizeCrop(drag.start, handle, dx, dy, bounds, { ratio, snapThreshold });
    setGuides(snap.guides);
    onCropChange(snap.rect);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    const drag = dragRef.current;
    let effectivePan = scale.pan;

    if (pan) {
      effectivePan = nextPanFor(pan, event.clientX, event.clientY);

      if (effectivePan.x !== scale.pan.x || effectivePan.y !== scale.pan.y) {
        onScaleChange({ zoom: scale.zoom, pan: effectivePan });
      }
    }

    if (!drag) {
      if (pan) return;

      if (tool === "select") {
        const point = toSource(event.clientX, event.clientY);
        const hit =
          isInsidePicture(point, bounds) && hitTestText(items, point, TEXT_HIT_PADDING) !== null;
        setHoverText((previous) => (previous === hit ? previous : hit));
      } else if (hoverText) {
        setHoverText(false);
      }

      return;
    }

    if (drag.mode === "draw") {
      extendStroke(drag, event, effectivePan);

      return;
    }

    if (drag.mode === "text-move") {
      dragText(drag, event, effectivePan);

      return;
    }

    const snapThreshold = event.ctrlKey ? 0 : snapThresholdForScale(view.scale);
    dragCrop(drag, drag.mode, event, snapThreshold, effectivePan);
  };

  return { handlePointerMove };
}
