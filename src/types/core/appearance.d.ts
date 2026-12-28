import type { ThemeState } from "@/types/graphics/tokens";

export interface ThemePrePaintPayload extends ThemeState {
  schema: number;
}
