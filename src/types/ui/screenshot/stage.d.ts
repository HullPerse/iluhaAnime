import type {
  ChangeEvent,
  Dispatch,
  ForwardedRef,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
  SetStateAction,
} from "react";

import type {
  AnnotationItem,
  CropBounds,
  CropGuide,
  CropPan,
  CropPoint,
  CropRect,
  CropView,
  ScreenshotScale,
  ScreenshotTool,
} from "@/types/core/screenshot";
import type { DragState, PanState, StageHandle, TextEditor } from "@/types/core/stage.screenshot";

export interface StagePictureProps {
  src: string;
  alt: string;
  scale: ScreenshotScale;
}

export interface StageSurfaceProps {
  surfaceRef: RefObject<HTMLDivElement | null>;
  handlePointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  handlePointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  handlePointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  handleDoubleClick: (event: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void;
  tool: ScreenshotTool;
  view: CropView;
  blurSigma: number;
  maskUrl: string | null;
  bounds: CropBounds;
  inkRef: RefObject<HTMLCanvasElement | null>;
  editor: TextEditor | null;
  inputRef: RefObject<HTMLInputElement | null>;
  color: string;
  label: string;
  handleEditorKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  handleCommitEditor: () => void;
  handleChange: (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  crop: CropRect | null;
  guides: CropGuide[];
  hoverText: boolean;
  onCropChange: (rect: CropRect | null) => void;
}

export interface StageStateOptions {
  bounds: CropBounds;
  scale: ScreenshotScale;
  items: AnnotationItem[];
  size: number;
}

export interface StagePaintOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  onScaleChange: (scale: ScreenshotScale) => void;
  bounds: CropBounds;
  scale: ScreenshotScale;
  maskRef: RefObject<HTMLCanvasElement | null>;
  inkRef: RefObject<HTMLCanvasElement | null>;
  paintedItems: AnnotationItem[];
  draft: AnnotationItem | null;
  family: string;
  items: AnnotationItem[];
  editor: TextEditor | null;
  inputRef: RefObject<HTMLInputElement | null>;
  handleRef: ForwardedRef<StageHandle> | undefined;
  blurSigma: number;
  surfaceRef: RefObject<HTMLDivElement | null>;
}

export interface StageMaskOptions {
  maskRef: RefObject<HTMLCanvasElement | null>;
  items: AnnotationItem[];
}

export interface StageTextOptions {
  editorRef: RefObject<TextEditor | null>;
  setEditor: Dispatch<SetStateAction<TextEditor | null>>;
  commitEditor: () => void;
  tool: ScreenshotTool;
  items: AnnotationItem[];
  toSource: (clientX: number, clientY: number) => CropPoint;
}

export interface StageReleaseOptions {
  dragRef: RefObject<DragState | null>;
  panRef: RefObject<PanState | null>;
  setGuides: Dispatch<SetStateAction<CropGuide[]>>;
  setHoverText: Dispatch<SetStateAction<boolean>>;
  surfaceRef: RefObject<HTMLDivElement | null>;
  draftRef: RefObject<AnnotationItem | null>;
  setCurrentDraft: (next: AnnotationItem | null) => void;
  finishDrag: (drag: DragState) => void;
}

export interface StageDownOptions {
  measure: () => void;
  panRef: RefObject<PanState | null>;
  scale: ScreenshotScale;
  grabPointer: (pointerId: number) => void;
  toSource: (clientX: number, clientY: number) => CropPoint;
  crop: CropRect | null;
  bounds: CropBounds;
  tool: ScreenshotTool;
  editorRef: RefObject<TextEditor | null>;
  commitEditor: () => void;
  size: number;
  setEditor: Dispatch<SetStateAction<TextEditor | null>>;
  items: AnnotationItem[];
  dragRef: RefObject<DragState | null>;
  setCurrentDraft: (next: AnnotationItem | null) => void;
  color: string;
  containerBox: () => CropBounds;
  containerRef: RefObject<HTMLDivElement | null>;
  view: CropView;
}

export interface StageMoveOptions {
  toSourceWithPan: (clientX: number, clientY: number, pan: CropPan) => CropPoint;
  bounds: CropBounds;
  setGuides: Dispatch<SetStateAction<CropGuide[]>>;
  onCropChange: (rect: CropRect | null) => void;
  view: CropView;
  panRef: RefObject<PanState | null>;
  dragRef: RefObject<DragState | null>;
  scale: ScreenshotScale;
  nextPanFor: (pan: PanState, clientX: number, clientY: number) => CropPan;
  onScaleChange: (scale: ScreenshotScale) => void;
  tool: ScreenshotTool;
  toSource: (clientX: number, clientY: number) => CropPoint;
  items: AnnotationItem[];
  setHoverText: Dispatch<SetStateAction<boolean>>;
  hoverText: boolean;
  extendStroke: (drag: DragState, event: ReactPointerEvent<HTMLDivElement>, pan: CropPan) => void;
  dragText: (drag: DragState, event: ReactPointerEvent<HTMLDivElement>, pan: CropPan) => void;
}

export interface StageStrokeOptions {
  drag: DragState;
  draftRef: RefObject<AnnotationItem | null>;
  setCurrentDraft: (next: AnnotationItem | null) => void;
  toSourceWithPan: (clientX: number, clientY: number, pan: CropPan) => CropPoint;
  event: ReactPointerEvent<HTMLDivElement>;
  pan: CropPan;
}

export interface StageTextDragOptions {
  drag: DragState;
  items: AnnotationItem[];
  view: CropView;
  setCurrentDraft: (next: AnnotationItem | null) => void;
  event: ReactPointerEvent<HTMLDivElement>;
  pan: CropPan;
}

export interface StageFinishOptions {
  drag: DragState;
  draftRef: RefObject<AnnotationItem | null>;
  items: AnnotationItem[];
  onCommit: (items: AnnotationItem[]) => void;
  setCurrentDraft: (next: AnnotationItem | null) => void;
}
