import type { SavedScreenshot } from "@/types/core/screenshot";

export interface ScreenshotCmdOptions {
  saved?: SavedScreenshot;
  failSave?: boolean;
  failCopy?: boolean;
}
