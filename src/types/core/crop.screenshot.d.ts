import type { CropBounds, CropGuide, CropRect, CropView } from "@/types/core/screenshot";

export interface CropFrameProps {
  bounds: CropBounds;
  crop: CropRect;
  view: CropView;
  guides: CropGuide[];
  label: string;
  moveCursor?: string;
  onChange: (rect: CropRect) => void;
}
