import type { PreviewFrame } from "@/types/core/upscale";

export interface PreviewState {
  key: string;
  frames: PreviewFrame[];
  loading: boolean;
  error: string | null;
}
