export type ScreenshotFormat = "png" | "jpeg";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface SavedScreenshot {
  path: string;
  width: number;
  height: number;
}

export type ScreenshotCapture = SavedScreenshot & { defaultDir: string };

export type ScreenshotVideoRect = Rect;

export interface ShotCaptureOpts {
  videoElement?: () => HTMLElement | null;
}

export type CropRect = Rect;

export interface CropBounds {
  width: number;
  height: number;
}

export type CropPoint = Point;

export interface CropFrame {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type CropHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw" | "move";

export interface CropGuide {
  axis: "x" | "y";
  value: number;
}

export interface CropSnap {
  rect: CropRect;
  guides: CropGuide[];
}

export type CropPan = Point;

export type CropView = CropFrame & { scale: number };

export interface ScreenshotScale {
  zoom: number;
  pan: CropPan;
}

export type ScreenshotTool = "select" | "pencil" | "eraser" | "text" | "blur";

type InkTool = Exclude<ScreenshotTool, "select" | "text">;

export interface StrokeItem {
  id: string;
  kind: "stroke";
  tool: InkTool;
  color: string;
  size: number;
  points: CropPoint[];
}

export interface TextItem {
  id: string;
  kind: "text";
  color: string;
  size: number;
  point: CropPoint;
  text: string;
  width: number;
  height: number;
}

export type AnnotationItem = StrokeItem | TextItem;

export interface AnnotationHistory {
  past: AnnotationItem[][];
  present: AnnotationItem[];
  future: AnnotationItem[][];
}

interface BlurLayerPayload {
  mask: string;
  sigma: number;
}

export interface ShotLayersData {
  drawing?: string;
  blur?: BlurLayerPayload;
}

export interface ScreenshotSession {
  capture: ScreenshotCapture | null;
  close: () => void;
}
