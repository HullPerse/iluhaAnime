import type { PointerEvent as ReactPointerEvent } from "react";

import StagePicture from "@/components/shared/screenshot/stage/picture.stage";
import StageSurface from "@/components/shared/screenshot/stage/surface.stage";
import { useCommitEditor } from "@/hooks/screenshot/commit.hook";
import { useStagePointerDown } from "@/hooks/screenshot/stage/down.hook";
import { useStageMask } from "@/hooks/screenshot/stage/mask.hook";
import { useStagePointerMove } from "@/hooks/screenshot/stage/move.hook";
import { useStagePaint } from "@/hooks/screenshot/stage/paint.hook";
import { useStagePointerUp } from "@/hooks/screenshot/stage/release.hook";
import { useStageState } from "@/hooks/screenshot/stage/state.hook";
import { useStageTextEditor } from "@/hooks/screenshot/stage/text.hook";
import { dragText, extendStroke, finishStageDrag } from "@/lib/screenshot/stage/drag.utils";
import type { CropPan } from "@/types/core/screenshot";
import type { DragState, ScreenshotStageProps } from "@/types/core/stage.screenshot";

function ScreenshotStage({
  src,
  alt,
  label,
  family,
  bounds,
  crop,
  scale,
  tool,
  color,
  size,
  items,
  handleRef,
  onCropChange,
  onScaleChange,
  onCommit,
}: ScreenshotStageProps) {
  const state = useStageState({ bounds, scale, items, size });
  const { grabPointer } = useStagePaint({
    ...state,
    bounds,
    scale,
    items,
    family,
    handleRef,
    onScaleChange,
  });
  const { maskUrl } = useStageMask({ maskRef: state.maskRef, items });
  const { commitEditor } = useCommitEditor({ ...state, color, family, items, onCommit });
  const { handlePointerDown, nextPanFor, toSourceWithPan } = useStagePointerDown({
    ...state,
    scale,
    grabPointer,
    crop,
    bounds,
    tool,
    commitEditor,
    size,
    items,
    color,
  });
  const handleExtendStroke = (
    drag: DragState,
    event: ReactPointerEvent<HTMLDivElement>,
    pan: CropPan,
  ) => extendStroke({ ...state, drag, toSourceWithPan, event, pan });
  const handleDragText = (
    drag: DragState,
    event: ReactPointerEvent<HTMLDivElement>,
    pan: CropPan,
  ) => dragText({ ...state, drag, items, event, pan });
  const { handlePointerMove } = useStagePointerMove({
    ...state,
    bounds,
    onCropChange,
    scale,
    nextPanFor,
    onScaleChange,
    tool,
    items,
    extendStroke: handleExtendStroke,
    dragText: handleDragText,
    toSourceWithPan,
  });
  const finishDrag = (drag: DragState) =>
    finishStageDrag({
      drag,
      draftRef: state.draftRef,
      items,
      onCommit,
      setCurrentDraft: state.setCurrentDraft,
    });
  const { handlePointerUp } = useStagePointerUp({ ...state, finishDrag });
  const textHandlers = useStageTextEditor({ ...state, commitEditor, tool, items });

  return (
    <div
      ref={state.containerRef}
      data-testid="screenshot-stage"
      className="windows95-border relative h-[50vh] min-h-56 w-full shrink-0 overflow-hidden bg-black/20"
    >
      <StagePicture src={src} alt={alt} scale={scale} />
      <StageSurface
        {...state}
        {...textHandlers}
        maskUrl={maskUrl}
        handlePointerDown={handlePointerDown}
        handlePointerMove={handlePointerMove}
        handlePointerUp={handlePointerUp}
        bounds={bounds}
        tool={tool}
        color={color}
        label={label}
        crop={crop}
        onCropChange={onCropChange}
      />
    </div>
  );
}

export default ScreenshotStage;
