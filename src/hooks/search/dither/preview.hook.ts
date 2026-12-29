import { useCallback } from "react";
import { systemApi } from "@/api/system.api";
import { DITHER_BAKE_TIMEOUT_MS } from "@/config/graphics/dither.config";
import { useI18n } from "@/hooks/i18n.hook";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import type { ScheduledTask } from "@/types/core/shared";
import { attempt, attemptSync } from "@hullperse/hp_utils/attempt";
import { toUserImage } from "@/lib/graphics/image.utils";
import { showError } from "@/lib/core/ui/notification.utils";
import type { DitherEffectOptions } from "@/types/graphics/dither";
import type { UserImage } from "@/types/core/userimage";

export function usePreviewActions({
  canSave,
  saving,
  renderStale,
  setSaving,
  setBaking,
  setBakeProgress,
  bakeStageRef,
  bakeTimerRef,
  stopBaking,
  t,
  bakeStartedRef,
  bakeRef,
  image,
  onSaved,
  onBack,
  setCanSave,
  patchOptions,
}: {
  canSave: boolean;
  saving: boolean;
  renderStale: boolean;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  setBaking: React.Dispatch<React.SetStateAction<boolean>>;
  setBakeProgress: React.Dispatch<React.SetStateAction<{ done: number; total: number } | null>>;
  bakeStageRef: React.RefObject<"database" | "frame">;
  bakeTimerRef: React.RefObject<ScheduledTask | null>;
  stopBaking: () => void;
  t: ReturnType<typeof useI18n>["t"];
  bakeStartedRef: React.RefObject<boolean>;
  bakeRef: React.RefObject<HTMLCanvasElement | null>;
  image: UserImage;
  onSaved: (image: UserImage) => void;
  onBack: () => void;
  setCanSave: React.Dispatch<React.SetStateAction<boolean>>;
  patchOptions: (partial: Partial<DitherEffectOptions>) => void;
}) {
  const save = useCallback<() => void>(() => {
    if (!canSave || saving || renderStale) return;
    setSaving(true);
    setBaking(true);
    setBakeProgress(null);
    bakeStageRef.current = "frame";
    bakeTimerRef.current?.cancel();
    bakeTimerRef.current = scheduleTask("timeout", DITHER_BAKE_TIMEOUT_MS, () => {
      const stage = bakeStageRef.current;
      stopBaking();
      showError(
        t("common.error"),
        t(
          stage === "frame"
            ? "search.dither.bake.timeout.frame"
            : "search.dither.bake.timeout.database",
        ),
      );
    });
  }, [
    canSave,
    saving,
    renderStale,
    setSaving,
    setBaking,
    setBakeProgress,
    bakeStageRef,
    bakeTimerRef,
    stopBaking,
    t,
  ]);

  const bakeFullFrame = useCallback<() => Promise<void>>(async () => {
    if (bakeStartedRef.current) return;
    bakeStartedRef.current = true;
    bakeStageRef.current = "database";
    const canvas = bakeRef.current;

    if (!canvas) {
      stopBaking();

      return;
    }

    const [dataUrl, toDataError] = attemptSync(() => canvas.toDataURL("image/png"));

    if (toDataError) {
      stopBaking();
      showError(t("common.error"), t("search.dither.save.error"));

      return;
    }

    const [updated, error] = await attempt(systemApi.updateDitherImageData(image.id, dataUrl));
    bakeTimerRef.current?.cancel();
    bakeTimerRef.current = null;
    bakeStartedRef.current = false;
    setSaving(false);
    setBaking(false);
    setBakeProgress(null);

    if (error) return showError(t("common.error"), t("search.dither.save.error"));
    onSaved(toUserImage(updated));
    onBack();
  }, [
    bakeStartedRef,
    bakeStageRef,
    bakeRef,
    stopBaking,
    t,
    image,
    bakeTimerRef,
    setSaving,
    setBaking,
    setBakeProgress,
    onSaved,
    onBack,
  ]);

  const handleSetCanSave = useCallback<() => void>(() => setCanSave(true), [setCanSave]);
  const handleShowError = useCallback<(message: string) => void>(
    (message) => showError(t("common.error"), message),
    [t],
  );
  const handleBakeFullFrame = useCallback<() => Promise<void>>(
    () => bakeFullFrame(),
    [bakeFullFrame],
  );
  const handleSetBakeProgress = useCallback<(done: number, total: number) => void>(
    (done, total) => setBakeProgress({ done, total }),
    [setBakeProgress],
  );
  const handleError = useCallback<(message: string) => void>(
    (message) => {
      stopBaking();
      showError(t("common.error"), message);
    },
    [stopBaking, t],
  );
  const handlePatchOptions = useCallback<() => void>(
    () => patchOptions({ monochrome: false }),
    [patchOptions],
  );

  return {
    save,
    handleSetCanSave,
    handleShowError,
    handleBakeFullFrame,
    handleSetBakeProgress,
    handleError,
    handlePatchOptions,
  };
}
