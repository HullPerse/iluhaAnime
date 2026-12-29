import { CROP_ZOOM_FIT } from "@/config/graphics/screenshot.config";
import { NO_PAN } from "@/lib/core/graphics/crop.utils";
import type { ScreenshotScale } from "@/types/core/screenshot";

export const FIT: ScreenshotScale = { zoom: CROP_ZOOM_FIT, pan: NO_PAN };
