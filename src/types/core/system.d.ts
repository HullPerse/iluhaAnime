import type { ApiTransport } from "@/types/core/transport";
import type { CropRect, ScreenshotFormat, ShotLayersData } from "@/types/core/screenshot";

export interface SystemApiConfig {
  transport?: ApiTransport;
}

export interface SaveScreenshotInput {
  sourcePath: string;
  dir: string;
  name: string;
  format: ScreenshotFormat;
  crop: CropRect | null;
  layers?: ShotLayersData;
}
