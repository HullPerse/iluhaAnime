import { openPath } from "@tauri-apps/plugin-opener";
import { useCallback } from "react";

import { systemApi } from "@/api/system.api";
import { showError } from "@/lib/core/ui/notification.utils";
import { patchSettings } from "@/store/settings.store";
import type { ScreenshotSaveOptions } from "@/types/ui/screenshot/save";
import { attempt, attemptSequence, reportBackgroundError } from "@hullperse/hp_utils/attempt";

export function useScreenshotSave({
  canSave,
  setSaving,
  capture,
  dir,
  name,
  format,
  selection,
  stageRef,
  t,
  openFolder,
  onClose,
}: ScreenshotSaveOptions) {
  const save = useCallback<() => Promise<void>>(async () => {
    if (!canSave) return;
    setSaving(true);

    const error = await attemptSequence(
      [
        () =>
          systemApi.saveScreenshot({
            sourcePath: capture.path,
            dir,
            name: name.trim(),
            format,
            crop: selection,
            layers: stageRef.current?.layers() ?? undefined,
          }),
      ],
      { onFinally: () => setSaving(false) },
    );

    if (error) {
      showError(t("common.error"), t("screenshot.save.error"));

      return;
    }

    patchSettings({
      screenshotDir: dir,
      screenshotFormat: format,
      screenshotOpenFolder: openFolder,
    });
    onClose();

    if (!openFolder) return;
    const [, openError] = await attempt(openPath(dir));

    if (openError) reportBackgroundError("screenshot.open-folder", openError);
  }, [canSave, setSaving, capture, dir, name, format, selection, stageRef, t, openFolder, onClose]);

  return { save };
}
