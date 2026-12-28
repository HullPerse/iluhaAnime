import type { ScreenshotTool } from "@/types/core/screenshot";

export interface ShotToolbarProps {
  tool: ScreenshotTool;
  color: string;
  brushSize: number;
  textSize: number;
  canUndo: boolean;
  canRedo: boolean;
  canClear: boolean;
  onToolChange: (tool: ScreenshotTool) => void;
  onColorChange: (color: string) => void;
  onBrushSizeChange: (size: number) => void;
  onTextSizeChange: (size: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
}
