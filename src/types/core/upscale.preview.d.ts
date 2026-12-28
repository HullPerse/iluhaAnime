import type { PreviewFrame } from "@/types/core/upscale";

export interface UpscalePrevCtrl {
  frames: PreviewFrame[];
  loading: boolean;
  error: string | null;
  load: () => void;
}
