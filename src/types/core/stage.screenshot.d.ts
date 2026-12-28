import type { ForwardedRef } from "react";
import type {
  AnnotationItem,
  CropBounds,
  CropHandle,
  CropPan,
  CropPoint,
  CropRect,
  ScreenshotScale,
  ScreenshotTool,
} from "@/types/core/screenshot";
import type { StageHandle } from "@/types/core/stage.screenshot";

import type { ShotLayersData } from "@/types/core/screenshot";

export interface StageHandle {
  layers: () => ShotLayersData | null;
}

export interface DragState {
  mode: CropHandle | "start" | "draw" | "text-move";
  anchor: CropPoint;
  pointerX: number;
  pointerY: number;
  start: CropRect | null;
  panStart: CropPan;
  itemId: string;
  moved: boolean;
}

export interface PanState {
  panStart: CropPan;
  pointerX: number;
  pointerY: number;
}

export interface TextEditor {
  point: CropPoint;
  value: string;
  editingId: string | null;

  size: number;
}

export interface ScreenshotStageProps {
  src: string;
  alt: string;
  label: string;
  family: string;
  bounds: CropBounds;
  crop: CropRect | null;
  scale: ScreenshotScale;
  tool: ScreenshotTool;
  color: string;
  size: number;
  items: AnnotationItem[];
  handleRef?: ForwardedRef<StageHandle>;
  onCropChange: (rect: CropRect | null) => void;
  onScaleChange: (scale: ScreenshotScale) => void;
  onCommit: (items: AnnotationItem[]) => void;
}
