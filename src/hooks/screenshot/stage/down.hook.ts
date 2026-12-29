import type { PointerEvent as ReactPointerEvent } from "react";

import {
  CROP_HANDLES,
  STAGE_LEFT_BUTTON,
  STAGE_RIGHT_BUTTON,
  TEXT_HIT_PADDING,
} from "@/config/graphics/screenshot.config";
import { hitTestText, nextAnnotationId } from "@/lib/core/graphics/annotation.utils";
import { clampPan, isInsidePicture } from "@/lib/core/graphics/crop.utils";
import type { CropPan, CropPoint } from "@/types/core/screenshot";
import type { DragState, PanState } from "@/types/core/stage.screenshot";
import type { StageDownOptions } from "@/types/ui/screenshot/stage";

export function useStagePointerDown({
  measure,
  panRef,
  scale,
  grabPointer,
  toSource,
  crop,
  bounds,
  tool,
  editorRef,
  commitEditor,
  size,
  setEditor,
  items,
  dragRef,
  setCurrentDraft,
  color,
  containerBox,
  containerRef,
  view,
}: StageDownOptions) {
  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const isEditorTarget =
      event.target instanceof HTMLElement && event.target.dataset.textEditor === "true";

    if (isEditorTarget) return;
    const button = event.button ?? STAGE_LEFT_BUTTON;

    if (button !== STAGE_LEFT_BUTTON && button !== STAGE_RIGHT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    measure();

    if (button === STAGE_RIGHT_BUTTON) {
      panRef.current = {
        panStart: scale.pan,
        pointerX: event.clientX,
        pointerY: event.clientY,
      };
      grabPointer(event.pointerId);

      return;
    }

    const anchor = toSource(event.clientX, event.clientY);
    const base: DragState = {
      mode: "start",
      anchor,
      pointerX: event.clientX,
      pointerY: event.clientY,
      start: crop,
      panStart: scale.pan,
      itemId: "",
      moved: false,
    };

    if (!isInsidePicture(anchor, bounds)) return;

    if (tool === "text") {
      const editing = editorRef.current?.editingId ?? null;
      commitEditor();

      if (editing) return;
      editorRef.current = { point: anchor, value: "", editingId: null, size };
      setEditor(editorRef.current);

      return;
    }

    grabPointer(event.pointerId);
    const handleValue =
      event.target instanceof HTMLElement ? event.target.dataset.handle : undefined;
    const handle = CROP_HANDLES.find((candidate) => candidate === handleValue);

    if (tool === "select") {
      const hit = hitTestText(items, anchor, TEXT_HIT_PADDING);

      if (hit) {
        dragRef.current = { ...base, mode: "text-move", itemId: hit.id, start: null };

        return;
      }

      dragRef.current = { ...base, mode: handle ?? "start" };

      return;
    }

    const id = nextAnnotationId();
    dragRef.current = { ...base, mode: "draw", itemId: id };
    setCurrentDraft({ id, kind: "stroke", tool, color, size, points: [anchor] });
  };

  const nextPanFor = (pan: PanState, clientX: number, clientY: number): CropPan =>
    clampPan(bounds, containerBox(), scale.zoom, {
      x: pan.panStart.x + (clientX - pan.pointerX),
      y: pan.panStart.y + (clientY - pan.pointerY),
    });

  const toSourceWithPan = (clientX: number, clientY: number, pan: CropPan): CropPoint => {
    const rect = containerRef.current?.getBoundingClientRect();
    const current = view.scale > 0 ? view.scale : 1;

    return {
      x: (clientX - (rect?.left ?? 0) - view.left - (pan.x - scale.pan.x)) / current,
      y: (clientY - (rect?.top ?? 0) - view.top - (pan.y - scale.pan.y)) / current,
    };
  };

  return { handlePointerDown, nextPanFor, toSourceWithPan };
}
