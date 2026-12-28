import type { DitherRGB } from "@/types/graphics/dither";
import { Pipette } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { systemApi } from "@/api/system.api";
import DitherCanvas from "@/components/shared/dither.component";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import Modal from "@/components/shared/modal.component";
import ProgressBar from "@/components/shared/progress.component";
import { Button } from "@/components/ui/button.component";
import Slider from "@/components/ui/range.component";
import {
  DITHER_BAKE_MAX_SIDE,
  DITHER_BAKE_TIMEOUT_MS,
  DITHER_DEFAULTS,
  DITHER_MATRIX_LABELS,
  DITHER_MODE_LABELS,
  DITHER_PRESETS,
  DITHER_PRESET_LABELS,
  resolveDitherPreset,
  resolveDitherPresetScale,
} from "@/config/graphics/dither.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useDebouncedValue } from "@/hooks/pacer.hook";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import type { ScheduledTask } from "@/types/core/shared";
import { attempt, attemptSync } from "@hullperse/hp_utils/attempt";
import {
  PALETTE_MAX_COLORS,
  PALETTE_MIN_COLORS,
  extractPalette,
} from "@/lib/graphics/dither.utils";
import { toUserImage } from "@/lib/graphics/image.utils";
import { showError } from "@/lib/core/ui/notification.utils";
import type {
  DitherEffectOptions,
  DitherMatrix,
  DitherMode,
  DitherPresetId,
} from "@/types/graphics/dither";
import type { UserImage } from "@/types/core/userimage";

import DitherControls from "@/routes/components/search/modern/dither/preview/controls.preview";
import { PalettePresetStrip } from "@/routes/components/search/modern/dither/preview/palette.preset.preview";
import { PaletteSwatchStrip } from "@/routes/components/search/modern/dither/preview/palette.swatch.preview";

function DitherPreviewModal({
  image,
  onBack,
  onSaved,
}: {
  image: UserImage;
  onBack: () => void;
  onSaved: (image: UserImage) => void;
}) {
  const { t } = useI18n();
  const [presetId, setPresetId] = useState<DitherPresetId>("none");
  const [options, setOptions] = useState<DitherEffectOptions>(() => resolveDitherPreset("none"));
  const [scale, setScale] = useState<number>(DITHER_DEFAULTS.scale);
  const [renderScale] = useDebouncedValue(scale, { wait: 200 });
  const [renderOptions] = useDebouncedValue(options, { wait: 200 });
  const renderStale = renderOptions !== options || renderScale !== scale;
  const bakeRef = useRef<HTMLCanvasElement | null>(null);
  const bakeStartedRef = useRef<boolean>(false);
  const bakeStageRef = useRef<"frame" | "database">("frame");
  const [canSave, setCanSave] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [baking, setBaking] = useState<boolean>(false);
  const [bakeProgress, setBakeProgress] = useState<{ done: number; total: number } | null>(null);
  const bakeTimerRef = useRef<ScheduledTask | null>(null);
  const src = image.originalUrl ?? image.url;

  const applyPreset = (id: DitherPresetId) => {
    setPresetId(id);
    setOptions(resolveDitherPreset(id));
    setScale(resolveDitherPresetScale(id) ?? DITHER_DEFAULTS.scale);
    setCanSave(false);
  };

  const handleOptionPatch = useCallback<(partial: Partial<DitherEffectOptions>) => void>(
    (partial: Partial<DitherEffectOptions>) => {
      setOptions((prev) => ({ ...prev, ...partial }));
      setCanSave(false);
    },
    [setOptions, setCanSave],
  );

  const [extracting, setExtracting] = useState<boolean>(false);
  const extractFromImage = () => {
    if (extracting) return;
    setExtracting(true);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const [, error] = attemptSync(() => {
        const ratio = Math.min(1, 64 / Math.max(1, img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        if (!ctx) throw new Error("2d context unavailable");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const palette = extractPalette(
          pixels,
          Math.max(PALETTE_MIN_COLORS, Math.min(PALETTE_MAX_COLORS, options.palette.length)),
        );

        if (palette.length === 0) throw new Error("no colors extracted");
        handleOptionPatch({ palette });
      });

      if (error) showError(t("common.error"), t("search.dither.palette.extract.error"));
      setExtracting(false);
    };

    img.onerror = () => {
      setExtracting(false);
      showError(t("common.error"), t("search.dither.palette.extract.error"));
    };

    img.src = src;
  };

  const stopBaking = useCallback<() => void>(() => {
    bakeTimerRef.current?.cancel();
    bakeTimerRef.current = null;
    bakeStartedRef.current = false;
    setSaving(false);
    setBaking(false);
    setBakeProgress(null);
  }, [bakeTimerRef, bakeStartedRef, setSaving, setBaking, setBakeProgress]);

  useEffect(() => () => bakeTimerRef.current?.cancel(), []);

  const {
    save,
    handleSetCanSave,
    handleShowError,
    handleBakeFullFrame,
    handleSetBakeProgress,
    handleError,
    handlePatchOptions,
  } = useLogicPart1({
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
    patchOptions: handleOptionPatch,
  });
  const handleClick = useCallback<() => void>(
    () => handleOptionPatch({ monochrome: true }),
    [handleOptionPatch],
  );
  const handleChange = useCallback<(palette: DitherRGB[]) => void>(
    (palette) => handleOptionPatch({ palette }),
    [handleOptionPatch],
  );
  const handlePick = useCallback<(palette: DitherRGB[]) => void>(
    (palette) => handleOptionPatch({ palette }),
    [handleOptionPatch],
  );
  const handleSliderChange = useCallback<(value: number) => void>(
    (value) => {
      setScale(value);
      setCanSave(false);
    },
    [setScale, setCanSave],
  );
  const handleSave = useCallback<() => void>(() => save(), [save]);

  return (
    <Modal
      header={t("search.dither.preview")}
      onClose={onBack}
      onBack={onBack}
      headerActions={
        <Button
          variant="bare"
          size="none"
          hint={t("search.dither.palette.from.image")}
          onClick={extractFromImage}
          disabled={extracting}
          className="windows95-active-border bg-primary text-text windows95-text flex size-5 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px disabled:cursor-default disabled:brightness-90"
        >
          <Pipette className="size-2.5" />
        </Button>
      }
      className="w-2xl"
      contentClassName="overflow-x-hidden"
    >
      <renderParts.part3
        src={src}
        renderScale={renderScale}
        renderOptions={renderOptions}
        handleSetCanSave={handleSetCanSave}
        handleShowError={handleShowError}
        baking={baking}
        bakeRef={bakeRef}
        handleBakeFullFrame={handleBakeFullFrame}
        handleSetBakeProgress={handleSetBakeProgress}
        handleError={handleError}
      />
      <renderParts.part4
        t={t}
        applyPreset={applyPreset}
        presetId={presetId}
        patchOptions={handleOptionPatch}
        options={options}
        handlePatchOptions={handlePatchOptions}
        handleClick={handleClick}
        handleChange={handleChange}
        handlePick={handlePick}
        scale={scale}
        handleSliderChange={handleSliderChange}
        handleSave={handleSave}
        canSave={canSave}
        saving={saving}
        renderStale={renderStale}
        bakeProgress={bakeProgress}
      />
    </Modal>
  );
}

export default DitherPreviewModal;

const renderParts = {
  part1: renderPart1,
  part2: renderPart2,
  part3: renderPart3,
  part4: renderPart4,
};

function renderPart1({
  t,
  applyPreset,
  presetId,
  patchOptions,
  options,
  handlePatchOptions,
  handleClick,
  handleChange,
  handlePick,
  scale,
  handleSliderChange,
}: {
  t: ReturnType<typeof useI18n>["t"];
  applyPreset: (id: import("@/types/graphics/dither").DitherPresetId) => void;
  presetId: import("@/types/graphics/dither").DitherPresetId;
  patchOptions: (partial: Partial<import("@/types/graphics/dither").DitherEffectOptions>) => void;
  options: import("@/types/graphics/dither").DitherEffectOptions;
  handlePatchOptions: () => void;
  handleClick: () => void;
  handleChange: (palette: import("@/types/graphics/dither").DitherRGB[]) => void;
  handlePick: (palette: import("@/types/graphics/dither").DitherRGB[]) => void;
  scale: number;
  handleSliderChange: (value: number) => void;
}) {
  return (
    <>
      <div className="flex flex-row flex-wrap gap-1">
        {DITHER_PRESETS.map((preset) => (
          <Button
            key={preset.id}
            className="h-5 max-w-full px-1 text-xs"
            title={t(DITHER_PRESET_LABELS[preset.id])}
            onClick={() => applyPreset(preset.id)}
            disabled={presetId === preset.id}
          >
            {t(DITHER_PRESET_LABELS[preset.id])}
          </Button>
        ))}
      </div>
      <div className="flex flex-row gap-1">
        {(["ordered", "floyd", "atkinson"] satisfies readonly DitherMode[]).map((mode) => (
          <Button
            key={mode}
            className="h-5 flex-1 px-1 text-xs"
            title={t(DITHER_MODE_LABELS[mode])}
            onClick={() => patchOptions({ mode })}
            disabled={options.mode === mode}
          >
            {t(DITHER_MODE_LABELS[mode])}
          </Button>
        ))}
      </div>
      <div className="flex flex-row gap-1">
        {(["bayer4", "bayer8", "blue64"] satisfies readonly DitherMatrix[]).map((matrix) => (
          <Button
            key={matrix}
            className="h-5 flex-1 px-1 text-xs"
            title={t(DITHER_MATRIX_LABELS[matrix])}
            onClick={() => patchOptions({ matrix })}
            disabled={options.matrix === matrix || options.mode !== "ordered"}
          >
            {t(DITHER_MATRIX_LABELS[matrix])}
          </Button>
        ))}
      </div>
      <div className="flex flex-row gap-1">
        <Button
          className="h-5 flex-1 px-1 text-xs"
          title={t("search.dither.mode.color")}
          onClick={handlePatchOptions}
          disabled={!options.monochrome}
        >
          {t("search.dither.mode.color")}
        </Button>
        <Button
          className="h-5 flex-1 px-1 text-xs"
          title={t("search.dither.mode.gray")}
          onClick={handleClick}
          disabled={options.monochrome}
        >
          {t("search.dither.mode.gray")}
        </Button>
      </div>
      <PaletteSwatchStrip palette={options.palette} onChange={handleChange} />
      <div className="flex flex-row items-stretch gap-1">
        <div className="flex-1">
          <PalettePresetStrip active={options.palette} onPick={handlePick} />
        </div>
      </div>
      <Slider
        label={t("search.dither.opt.scale")}
        min={0.1}
        max={1}
        step={0.05}
        value={scale}
        onChange={handleSliderChange}
      />
      <DitherControls options={options} onPatch={patchOptions} />
    </>
  );
}

function renderPart2({
  handleSave,
  canSave,
  saving,
  renderStale,
  bakeProgress,
  t,
}: {
  handleSave: () => void;
  canSave: boolean;
  saving: boolean;
  renderStale: boolean;
  bakeProgress: { done: number; total: number } | null;
  t: ReturnType<typeof useI18n>["t"];
}) {
  return (
    <section className="mt-auto flex w-full flex-row items-center justify-center gap-2">
      <Button
        className="w-[90%]"
        variant="success"
        onClick={handleSave}
        disabled={!canSave || saving || renderStale}
      >
        {saving ? (
          bakeProgress && bakeProgress.total > 0 ? (
            <span className="flex w-full items-center gap-2">
              <ProgressBar
                value={bakeProgress.done}
                max={bakeProgress.total}
                className="h-4 flex-1"
              />
              <span className="tabular-nums">
                {Math.round((bakeProgress.done / bakeProgress.total) * 100)}%
              </span>
            </span>
          ) : (
            <SmallLoader />
          )
        ) : (
          t("search.dither.save")
        )}
      </Button>
    </section>
  );
}

function renderPart3({
  src,
  renderScale,
  renderOptions,
  handleSetCanSave,
  handleShowError,
  baking,
  bakeRef,
  handleBakeFullFrame,
  handleSetBakeProgress,
  handleError,
}: {
  src: string;
  renderScale: number;
  renderOptions: import("@/types/graphics/dither").DitherEffectOptions;
  handleSetCanSave: () => void;
  handleShowError: (message: string) => void;
  baking: boolean;
  bakeRef: React.RefObject<HTMLCanvasElement | null>;
  handleBakeFullFrame: () => Promise<void>;
  handleSetBakeProgress: (done: number, total: number) => void;
  handleError: (message: string) => void;
}) {
  return (
    <>
      <DitherCanvas
        src={src}
        className="bg-primary h-56 w-full shrink-0"
        capToDisplay
        scale={renderScale}
        {...renderOptions}
        onReady={handleSetCanSave}
        onError={handleShowError}
      />
      {baking && (
        <DitherCanvas
          ref={bakeRef}
          src={src}
          className="hidden"
          maxLongSide={DITHER_BAKE_MAX_SIDE}
          scale={renderScale}
          {...renderOptions}
          onReady={handleBakeFullFrame}
          onProgress={handleSetBakeProgress}
          onError={handleError}
        />
      )}
    </>
  );
}

function renderPart4({
  t,
  applyPreset,
  presetId,
  patchOptions,
  options,
  handlePatchOptions,
  handleClick,
  handleChange,
  handlePick,
  scale,
  handleSliderChange,
  handleSave,
  canSave,
  saving,
  renderStale,
  bakeProgress,
}: {
  t: ReturnType<typeof useI18n>["t"];
  applyPreset: (id: import("@/types/graphics/dither").DitherPresetId) => void;
  presetId: import("@/types/graphics/dither").DitherPresetId;
  patchOptions: (partial: Partial<import("@/types/graphics/dither").DitherEffectOptions>) => void;
  options: import("@/types/graphics/dither").DitherEffectOptions;
  handlePatchOptions: () => void;
  handleClick: () => void;
  handleChange: (palette: import("@/types/graphics/dither").DitherRGB[]) => void;
  handlePick: (palette: import("@/types/graphics/dither").DitherRGB[]) => void;
  scale: number;
  handleSliderChange: (value: number) => void;
  handleSave: () => void;
  canSave: boolean;
  saving: boolean;
  renderStale: boolean;
  bakeProgress: { done: number; total: number } | null;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto">
      <renderParts.part1
        t={t}
        applyPreset={applyPreset}
        presetId={presetId}
        patchOptions={patchOptions}
        options={options}
        handlePatchOptions={handlePatchOptions}
        handleClick={handleClick}
        handleChange={handleChange}
        handlePick={handlePick}
        scale={scale}
        handleSliderChange={handleSliderChange}
      />
      <renderParts.part2
        handleSave={handleSave}
        canSave={canSave}
        saving={saving}
        renderStale={renderStale}
        bakeProgress={bakeProgress}
        t={t}
      />
    </div>
  );
}

function useLogicPart1({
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
  bakeTimerRef: React.RefObject<import("@/types/core/shared").ScheduledTask | null>;
  stopBaking: () => void;
  t: ReturnType<typeof useI18n>["t"];
  bakeStartedRef: React.RefObject<boolean>;
  bakeRef: React.RefObject<HTMLCanvasElement | null>;
  image: import("@/types/core/userimage").UserImage;
  onSaved: (image: import("@/types/core/userimage").UserImage) => void;
  onBack: () => void;
  setCanSave: React.Dispatch<React.SetStateAction<boolean>>;
  patchOptions: (partial: Partial<import("@/types/graphics/dither").DitherEffectOptions>) => void;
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
