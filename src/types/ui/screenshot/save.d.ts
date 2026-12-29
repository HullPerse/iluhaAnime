import type { Dispatch, RefObject, SetStateAction } from "react";

import type { useI18n } from "@/hooks/i18n.hook";
import type { CropRect, ScreenshotCapture, ScreenshotFormat } from "@/types/core/screenshot";
import type { StageHandle } from "@/types/core/stage.screenshot";

export interface ScreenshotSaveOptions {
  canSave: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  capture: ScreenshotCapture;
  dir: string;
  name: string;
  format: ScreenshotFormat;
  selection: CropRect | null;
  stageRef: RefObject<StageHandle | null>;
  t: ReturnType<typeof useI18n>["t"];
  openFolder: boolean;
  onClose: () => void;
}
