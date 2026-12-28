import type {
  DragState,
  PanState,
  TextEditor,
  ScreenshotStageProps,
} from "@/types/core/stage.screenshot";
import type { ChangeEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";

import CropFrame from "@/components/shared/screenshot/crop.screenshot";
import { CROP_MIN_SIZE, CROP_ZOOM_STEP } from "@/config/graphics/screenshot.config";
import {
  measureText,
  paintAnnotations,
  paintBlurMask,
} from "@/lib/core/graphics/annotation.draw.utils";
import { paintOffscreen } from "@/lib/graphics/screenshot.paint.utils";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import {
  appendPoint,
  blurSigmaFor,
  hasBlur,
  hasInk,
  hitTestText,
  isBlurItem,
  nextAnnotationId,
  withDraft,
} from "@/lib/core/graphics/annotation.utils";
import {
  clampPan,
  fitView,
  isInsidePicture,
  resizeCrop,
  snapThresholdForScale,
  startCrop,
  zoomAtPoint,
} from "@/lib/core/graphics/crop.utils";
import { attemptSync } from "@hullperse/hp_utils/attempt";
import type {
  AnnotationItem,
  CropBounds,
  CropGuide,
  CropHandle,
  CropPan,
  CropPoint,
  CropView,
  ShotLayersData,
} from "@/types/core/screenshot";

const LEFT_BUTTON = 0;
const RIGHT_BUTTON = 2;
const TEXT_HIT_PADDING = 3;
const CROP_HANDLES: readonly CropHandle[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw", "move"];

const handlePreventDefault: (event: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void = (
  event,
) => event.preventDefault();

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
  const {
    guides,
    setGuides,
    editor,
    setEditor,
    maskUrl,
    hoverText,
    setHoverText,
    containerRef,
    surfaceRef,
    inkRef,
    inputRef,
    dragRef,
    panRef,
    draftRef,
    editorRef,
    view,
    blurSigma,
    containerBox,
    measure,
    grabPointer,
    setCurrentDraft,
    toSource,
  } = useLogicPart5({ bounds, scale, items, size, onScaleChange, family, handleRef });

  const commitEditor = useCallback<() => void>(() => {
    const current = editorRef.current;
    editorRef.current = null;
    setEditor(null);
    const text = current?.value.trim() ?? "";

    if (!current || text.length === 0) return;
    const measured = measureText(
      inkRef.current?.getContext("2d") ?? null,
      family,
      current.size,
      text,
    );

    if (current.editingId) {
      onCommit(
        items.map((item) =>
          item.id === current.editingId && item.kind === "text"
            ? { ...item, text, width: measured.width, height: measured.height }
            : item,
        ),
      );

      return;
    }

    onCommit([
      ...items,
      {
        id: nextAnnotationId(),
        kind: "text",
        color,
        size: current.size,
        point: current.point,
        text,
        width: measured.width,
        height: measured.height,
      },
    ]);
  }, [color, family, items, onCommit, editorRef, inkRef, setEditor]);

  const { handlePointerDown, nextPanFor, toSourceWithPan } = useLogicPart3({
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
  });

  const extendStroke = (
    drag: DragState,
    event: ReactPointerEvent<HTMLDivElement>,
    pan: CropPan,
  ) => {
    drag.moved = true;
    const previous = draftRef.current;

    if (!previous || previous.kind !== "stroke") return;
    const point = toSourceWithPan(event.clientX, event.clientY, pan);
    setCurrentDraft({ ...previous, points: appendPoint(previous.points, point) });
  };

  const dragText = (drag: DragState, event: ReactPointerEvent<HTMLDivElement>, pan: CropPan) => {
    const target = items.find((item) => item.id === drag.itemId);

    if (!target || target.kind !== "text") return;
    drag.moved = true;
    const scaleValue = view.scale > 0 ? view.scale : 1;
    setCurrentDraft({
      ...target,
      point: {
        x:
          target.point.x + (event.clientX - drag.pointerX - (pan.x - drag.panStart.x)) / scaleValue,
        y:
          target.point.y + (event.clientY - drag.pointerY - (pan.y - drag.panStart.y)) / scaleValue,
      },
    });
  };

  const { handlePointerMove } = useLogicPart4({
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
  });

  const finishDrag = (drag: DragState) => {
    const finished = draftRef.current;

    if (drag.mode === "draw" && finished) {
      onCommit([...items, finished]);
      setCurrentDraft(null);

      return;
    }

    if (drag.mode === "text-move" && finished && drag.moved) {
      onCommit(withDraft(items, finished));
      setCurrentDraft(null);

      return;
    }

    if (finished) setCurrentDraft(null);
  };

  const {
    handlePointerUp,
    handleEditorKeyDown,
    handleDoubleClick,
    handleCommitEditor,
    handleChange,
  } = useLogicPart2({
    dragRef,
    panRef,
    setGuides,
    setHoverText,
    surfaceRef,
    draftRef,
    setCurrentDraft,
    finishDrag,
    editorRef,
    setEditor,
    commitEditor,
    tool,
    items,
    toSource,
  });

  return (
    <div
      ref={containerRef}
      data-testid="screenshot-stage"
      className="windows95-border relative h-[50vh] min-h-56 w-full shrink-0 overflow-hidden bg-black/20"
    >
      <renderParts.part1 src={src} alt={alt} scale={scale} />
      <renderParts.part2
        surfaceRef={surfaceRef}
        handlePointerDown={handlePointerDown}
        handlePointerMove={handlePointerMove}
        handlePointerUp={handlePointerUp}
        handleDoubleClick={handleDoubleClick}
        tool={tool}
        view={view}
        blurSigma={blurSigma}
        maskUrl={maskUrl}
        bounds={bounds}
        inkRef={inkRef}
        editor={editor}
        inputRef={inputRef}
        color={color}
        label={label}
        handleEditorKeyDown={handleEditorKeyDown}
        handleCommitEditor={handleCommitEditor}
        handleChange={handleChange}
        crop={crop}
        guides={guides}
        hoverText={hoverText}
        onCropChange={onCropChange}
      />
    </div>
  );
}

export default ScreenshotStage;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  src,
  alt,
  scale,
}: {
  src: string;
  alt: string;
  scale: import("@/types/core/screenshot").ScreenshotScale;
}) {
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className="absolute inset-0 h-full w-full object-contain select-none"
      style={{
        transform: `translate(${scale.pan.x}px, ${scale.pan.y}px) scale(${scale.zoom})`,
      }}
    />
  );
}

function renderPart2({
  surfaceRef,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
  handleDoubleClick,
  tool,
  view,
  blurSigma,
  maskUrl,
  bounds,
  inkRef,
  editor,
  inputRef,
  color,
  label,
  handleEditorKeyDown,
  handleCommitEditor,
  handleChange,
  crop,
  guides,
  hoverText,
  onCropChange,
}: {
  surfaceRef: React.RefObject<HTMLDivElement | null>;
  handlePointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerMove: (event: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerUp: (event: React.PointerEvent<HTMLDivElement>) => void;
  handleDoubleClick: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
  tool: import("@/types/core/screenshot").ScreenshotTool;
  view: import("@/types/core/screenshot").CropView;
  blurSigma: number;
  maskUrl: string | null;
  bounds: import("@/types/core/screenshot").CropBounds;
  inkRef: React.RefObject<HTMLCanvasElement | null>;
  editor: import("@/types/core/stage.screenshot").TextEditor | null;
  inputRef: React.RefObject<HTMLInputElement | null>;
  color: string;
  label: string;
  handleEditorKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  handleCommitEditor: () => void;
  handleChange: (event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  crop: import("@/types/core/screenshot").CropRect | null;
  guides: import("@/types/core/screenshot").CropGuide[];
  hoverText: boolean;
  onCropChange: (rect: import("@/types/core/screenshot").CropRect | null) => void;
}) {
  return (
    <div
      ref={surfaceRef}
      data-testid="screenshot-surface"
      className="absolute inset-0 touch-none select-none"
      onContextMenu={handlePreventDefault}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleDoubleClick}
    >
      <div
        data-testid="screenshot-picture"
        className={`absolute ${tool === "text" ? "cursor-text" : "cursor-crosshair"}`}
        style={{ height: view.height, left: view.left, top: view.top, width: view.width }}
      />
      {blurSigma > 0 && maskUrl && (
        <div
          data-testid="screenshot-blur"
          className="pointer-events-none absolute"
          style={{
            WebkitBackdropFilter: `blur(${blurSigma * view.scale}px)`,
            WebkitMaskImage: `url(${maskUrl})`,
            backdropFilter: `blur(${blurSigma * view.scale}px)`,
            height: view.height,
            left: view.left,
            maskImage: `url(${maskUrl})`,
            maskSize: "100% 100%",
            top: view.top,
            width: view.width,
          }}
        />
      )}
      <div
        data-testid="screenshot-space"
        className="pointer-events-none absolute z-(--z-panel)"
        style={{
          height: bounds.height,
          left: view.left,
          top: view.top,
          transform: `scale(${view.scale})`,
          transformOrigin: "0 0",
          width: bounds.width,
        }}
      >
        <canvas
          ref={inkRef}
          data-testid="screenshot-ink"
          width={bounds.width}
          height={bounds.height}
          className="absolute inset-0 h-full w-full"
        />
        {editor && (
          <input
            ref={inputRef}
            data-testid="screenshot-text-editor"
            data-text-editor="true"
            className="windows95-text pointer-events-auto absolute m-0 min-w-8 border border-dashed border-black bg-transparent p-0 outline-none"
            style={{
              color,
              fontSize: editor.size,
              left: editor.point.x,
              lineHeight: 1,
              top: editor.point.y,
            }}
            value={editor.value}
            aria-label={label}
            onKeyDown={handleEditorKeyDown}
            onBlur={handleCommitEditor}
            onChange={handleChange}
          />
        )}
      </div>
      {crop && (
        <CropFrame
          bounds={bounds}
          crop={crop}
          view={view}
          guides={guides}
          label={label}
          moveCursor={tool === "select" && hoverText ? "cursor-text" : "cursor-move"}
          onChange={onCropChange}
        />
      )}
    </div>
  );
}

function useLogicPart1({
  containerRef,
  onScaleChange,
  bounds,
  scale,
  maskRef,
  inkRef,
  paintedItems,
  draft,
  family,
  items,
  editor,
  inputRef,
  handleRef,
  blurSigma,
  surfaceRef,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  onScaleChange: (scale: import("@/types/core/screenshot").ScreenshotScale) => void;
  bounds: import("@/types/core/screenshot").CropBounds;
  scale: import("@/types/core/screenshot").ScreenshotScale;
  maskRef: React.RefObject<HTMLCanvasElement | null>;
  inkRef: React.RefObject<HTMLCanvasElement | null>;
  paintedItems: import("@/types/core/screenshot").AnnotationItem[];
  draft: import("@/types/core/screenshot").AnnotationItem | null;
  family: string;
  items: import("@/types/core/screenshot").AnnotationItem[];
  editor: import("@/types/core/stage.screenshot").TextEditor | null;
  inputRef: React.RefObject<HTMLInputElement | null>;
  handleRef: React.ForwardedRef<import("@/types/core/stage.screenshot").StageHandle> | undefined;
  blurSigma: number;
  surfaceRef: React.RefObject<HTMLDivElement | null>;
}) {
  useEffect(() => {
    const element = containerRef.current;

    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const current = {
        width: rect.width || element.clientWidth,
        height: rect.height || element.clientHeight,
      };
      const factor = event.deltaY < 0 ? CROP_ZOOM_STEP : 1 / CROP_ZOOM_STEP;
      onScaleChange(
        zoomAtPoint(bounds, current, scale.zoom, scale.pan, factor, {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        }),
      );
    };

    element.addEventListener("wheel", handleWheel, { passive: false });

    return () => element.removeEventListener("wheel", handleWheel);
  }, [bounds, onScaleChange, scale.pan, scale.zoom, containerRef]);

  useEffect(() => {
    if (!maskRef.current) maskRef.current = document.createElement("canvas");
    const mask = maskRef.current;
    mask.width = bounds.width;
    mask.height = bounds.height;
  }, [bounds.height, bounds.width, maskRef]);

  useEffect(() => {
    paintAnnotations(
      inkRef.current?.getContext("2d") ?? null,
      withDraft(paintedItems, draft),
      family,
      draft?.id ?? null,
    );
  }, [draft, family, paintedItems, inkRef]);

  useEffect(() => {
    if (editor) inputRef.current?.focus();
  }, [editor, inputRef]);

  useEffect(() => {
    if (typeof handleRef === "function" || !handleRef) return;
    handleRef.current = {
      layers: () => {
        const payload: ShotLayersData = {};

        if (hasInk(items)) {
          payload.drawing = paintOffscreen(bounds, (context) =>
            paintAnnotations(context, items, family),
          );
        }

        if (hasBlur(items)) {
          const mask = paintOffscreen(bounds, (context) => paintBlurMask(context, items));

          if (mask) payload.blur = { mask, sigma: blurSigma };
        }

        return payload.drawing || payload.blur ? payload : null;
      },
    };
  }, [blurSigma, bounds, family, handleRef, items]);

  const grabPointer = (pointerId: number) => {
    surfaceRef.current?.setPointerCapture?.(pointerId);
  };

  return { grabPointer };
}

function useLogicPart2({
  dragRef,
  panRef,
  setGuides,
  setHoverText,
  surfaceRef,
  draftRef,
  setCurrentDraft,
  finishDrag,
  editorRef,
  setEditor,
  commitEditor,
  tool,
  items,
  toSource,
}: {
  dragRef: React.RefObject<import("@/types/core/stage.screenshot").DragState | null>;
  panRef: React.RefObject<import("@/types/core/stage.screenshot").PanState | null>;
  setGuides: React.Dispatch<React.SetStateAction<import("@/types/core/screenshot").CropGuide[]>>;
  setHoverText: React.Dispatch<React.SetStateAction<boolean>>;
  surfaceRef: React.RefObject<HTMLDivElement | null>;
  draftRef: React.RefObject<import("@/types/core/screenshot").AnnotationItem | null>;
  setCurrentDraft: (next: import("@/types/core/screenshot").AnnotationItem | null) => void;
  finishDrag: (drag: import("@/types/core/stage.screenshot").DragState) => void;
  editorRef: React.RefObject<import("@/types/core/stage.screenshot").TextEditor | null>;
  setEditor: React.Dispatch<
    React.SetStateAction<import("@/types/core/stage.screenshot").TextEditor | null>
  >;
  commitEditor: () => void;
  tool: import("@/types/core/screenshot").ScreenshotTool;
  items: import("@/types/core/screenshot").AnnotationItem[];
  toSource: (clientX: number, clientY: number) => import("@/types/core/screenshot").CropPoint;
}) {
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

    const button = event.button ?? LEFT_BUTTON;

    if (button === RIGHT_BUTTON) {
      if (!panRef.current) return;
      panRef.current = null;

      if (!dragRef.current) {
        setHoverText(false);
        surfaceRef.current?.releasePointerCapture?.(event.pointerId);
      }

      return;
    }

    if (button !== LEFT_BUTTON) return;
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

  const handleEditorKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      editorRef.current = null;
      setEditor(null);

      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      commitEditor();
    }
  };

  const handleDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (tool !== "select") return;

    const condition2 =
      event.target instanceof HTMLElement && event.target.dataset.textEditor === "true";

    if (condition2) return;
    const hit = hitTestText(items, toSource(event.clientX, event.clientY), TEXT_HIT_PADDING);

    if (!hit) return;
    event.preventDefault();
    editorRef.current = { point: hit.point, value: hit.text, editingId: hit.id, size: hit.size };
    setEditor(editorRef.current);
  };

  const handleCommitEditor = useCallback<() => void>(() => commitEditor(), [commitEditor]);
  const handleChange = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >(
    (event) => {
      const current = editorRef.current;
      const next = current ? { ...current, value: event.target.value } : current;
      editorRef.current = next;
      setEditor(next);
    },
    [editorRef, setEditor],
  );

  return {
    handlePointerUp,
    handleEditorKeyDown,
    handleDoubleClick,
    handleCommitEditor,
    handleChange,
  };
}

function useLogicPart3({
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
}: {
  measure: () => void;
  panRef: React.RefObject<import("@/types/core/stage.screenshot").PanState | null>;
  scale: import("@/types/core/screenshot").ScreenshotScale;
  grabPointer: (pointerId: number) => void;
  toSource: (clientX: number, clientY: number) => import("@/types/core/screenshot").CropPoint;
  crop: import("@/types/core/screenshot").CropRect | null;
  bounds: import("@/types/core/screenshot").CropBounds;
  tool: import("@/types/core/screenshot").ScreenshotTool;
  editorRef: React.RefObject<import("@/types/core/stage.screenshot").TextEditor | null>;
  commitEditor: () => void;
  size: number;
  setEditor: React.Dispatch<
    React.SetStateAction<import("@/types/core/stage.screenshot").TextEditor | null>
  >;
  items: import("@/types/core/screenshot").AnnotationItem[];
  dragRef: React.RefObject<import("@/types/core/stage.screenshot").DragState | null>;
  setCurrentDraft: (next: import("@/types/core/screenshot").AnnotationItem | null) => void;
  color: string;
  containerBox: () => import("@/types/core/screenshot").CropBounds;
  containerRef: React.RefObject<HTMLDivElement | null>;
  view: import("@/types/core/screenshot").CropView;
}) {
  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const condition =
      event.target instanceof HTMLElement && event.target.dataset.textEditor === "true";

    if (condition) return;
    const button = event.button ?? LEFT_BUTTON;

    if (button !== LEFT_BUTTON && button !== RIGHT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    measure();

    if (button === RIGHT_BUTTON) {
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

function useLogicPart4({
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
}: {
  toSourceWithPan: (
    clientX: number,
    clientY: number,
    pan: import("@/types/core/screenshot").CropPan,
  ) => import("@/types/core/screenshot").CropPoint;
  bounds: import("@/types/core/screenshot").CropBounds;
  setGuides: React.Dispatch<React.SetStateAction<import("@/types/core/screenshot").CropGuide[]>>;
  onCropChange: (rect: import("@/types/core/screenshot").CropRect | null) => void;
  view: import("@/types/core/screenshot").CropView;
  panRef: React.RefObject<import("@/types/core/stage.screenshot").PanState | null>;
  dragRef: React.RefObject<import("@/types/core/stage.screenshot").DragState | null>;
  scale: import("@/types/core/screenshot").ScreenshotScale;
  nextPanFor: (
    pan: import("@/types/core/stage.screenshot").PanState,
    clientX: number,
    clientY: number,
  ) => import("@/types/core/screenshot").CropPan;
  onScaleChange: (scale: import("@/types/core/screenshot").ScreenshotScale) => void;
  tool: import("@/types/core/screenshot").ScreenshotTool;
  toSource: (clientX: number, clientY: number) => import("@/types/core/screenshot").CropPoint;
  items: import("@/types/core/screenshot").AnnotationItem[];
  setHoverText: React.Dispatch<React.SetStateAction<boolean>>;
  hoverText: boolean;
  extendStroke: (
    drag: import("@/types/core/stage.screenshot").DragState,
    event: React.PointerEvent<HTMLDivElement>,
    pan: import("@/types/core/screenshot").CropPan,
  ) => void;
  dragText: (
    drag: import("@/types/core/stage.screenshot").DragState,
    event: React.PointerEvent<HTMLDivElement>,
    pan: import("@/types/core/screenshot").CropPan,
  ) => void;
}) {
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

function useLogicPart5({
  bounds,
  scale,
  items,
  size,
  onScaleChange,
  family,
  handleRef,
}: {
  bounds: import("@/types/core/screenshot").CropBounds;
  scale: import("@/types/core/screenshot").ScreenshotScale;
  items: import("@/types/core/screenshot").AnnotationItem[];
  size: number;
  onScaleChange: (scale: import("@/types/core/screenshot").ScreenshotScale) => void;
  family: string;
  handleRef: React.ForwardedRef<import("@/types/core/stage.screenshot").StageHandle> | undefined;
}) {
  const [box, setBox] = useState<CropBounds>({ width: 0, height: 0 });
  const [guides, setGuides] = useState<CropGuide[]>([]);
  const [draft, setDraft] = useState<AnnotationItem | null>(null);
  const [editor, setEditor] = useState<TextEditor | null>(null);
  const [maskUrl, setMaskUrl] = useState<string | null>(null);
  const [hoverText, setHoverText] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<PanState | null>(null);
  const draftRef = useRef<AnnotationItem | null>(null);
  const editorRef = useRef<TextEditor | null>(null);
  const view: CropView = fitView(bounds, box, scale.zoom, scale.pan);
  const blurItems = useMemo<AnnotationItem[]>(() => items.filter(isBlurItem), [items]);

  const paintedItems = useMemo<AnnotationItem[]>(
    () => (editor?.editingId ? items.filter((item) => item.id !== editor.editingId) : items),
    [editor?.editingId, items],
  );
  const blurSigma = blurItems.length > 0 ? blurSigmaFor(blurItems[0]?.size ?? size) : 0;

  const containerBox = useCallback<() => CropBounds>((): CropBounds => {
    const element = containerRef.current;

    if (!element) return { width: 0, height: 0 };
    const rect = element.getBoundingClientRect();

    return {
      width: rect.width || element.clientWidth,
      height: rect.height || element.clientHeight,
    };
  }, []);

  const measure = useCallback<() => void>(() => {
    const next = containerBox();

    if (!next.width || !next.height) return;
    setBox((previous) =>
      previous.width === next.width && previous.height === next.height ? previous : next,
    );
  }, [containerBox]);

  useEffect(() => {
    measure();
    const task = scheduleTask("raf", 0, measure);
    const element = containerRef.current;

    if (!element || typeof ResizeObserver === "undefined") {
      return () => task.cancel();
    }

    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => {
      task.cancel();
      observer.disconnect();
    };
  }, [measure]);

  const { grabPointer } = useLogicPart1({
    containerRef,
    onScaleChange,
    bounds,
    scale,
    maskRef,
    inkRef,
    paintedItems,
    draft,
    family,
    items,
    editor,
    inputRef,
    handleRef,
    blurSigma,
    surfaceRef,
  });
  useEffect(() => {
    const mask = maskRef.current;

    if (!mask) return;
    paintBlurMask(mask.getContext("2d") ?? null, items);

    if (!hasBlur(items)) {
      setMaskUrl(null);

      return;
    }

    const [url] = attemptSync(() => mask.toDataURL("image/png"));
    setMaskUrl(url);
  }, [items, maskRef, setMaskUrl]);

  const setCurrentDraft = (next: AnnotationItem | null) => {
    draftRef.current = next;
    setDraft(next);
  };

  const toSource = (clientX: number, clientY: number): CropPoint => {
    const rect = containerRef.current?.getBoundingClientRect();
    const current = view.scale > 0 ? view.scale : 1;

    return {
      x: (clientX - (rect?.left ?? 0) - view.left) / current,
      y: (clientY - (rect?.top ?? 0) - view.top) / current,
    };
  };

  return {
    guides,
    setGuides,
    editor,
    setEditor,
    maskUrl,
    hoverText,
    setHoverText,
    containerRef,
    surfaceRef,
    inkRef,
    inputRef,
    dragRef,
    panRef,
    draftRef,
    editorRef,
    view,
    blurSigma,
    containerBox,
    measure,
    grabPointer,
    setCurrentDraft,
    toSource,
  };
}
