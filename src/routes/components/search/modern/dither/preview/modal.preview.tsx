import type { DitherRGB } from "@/types/graphics/dither";
import { Pipette } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePaletteExtraction } from "@/hooks/search/palette/extraction.hook";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import {
  DITHER_DEFAULTS,
  resolveDitherPreset,
  resolveDitherPresetScale,
} from "@/config/graphics/dither.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useDebouncedValue } from "@/hooks/pacer.hook";
import type { ScheduledTask } from "@/types/core/shared";
import type { DitherEffectOptions, DitherPresetId } from "@/types/graphics/dither";
import type { UserImage } from "@/types/core/userimage";
import { usePreviewActions } from "@/hooks/search/dither/preview.hook";
import PreviewStage from "@/routes/components/search/modern/dither/preview/stage.preview";
import PreviewPanel from "@/routes/components/search/modern/dither/preview/panel.preview";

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

  const { extracting, extractFromImage } = usePaletteExtraction({
    options,
    src,
    t,
    onPalette: handleOptionPatch,
  });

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
  } = usePreviewActions({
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
  const handlePaletteChange = useCallback<(palette: DitherRGB[]) => void>(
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
      <PreviewStage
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
      <PreviewPanel
        t={t}
        applyPreset={applyPreset}
        presetId={presetId}
        patchOptions={handleOptionPatch}
        options={options}
        handlePatchOptions={handlePatchOptions}
        handleClick={() => handleOptionPatch({ monochrome: true })}
        handleChange={handlePaletteChange}
        handlePick={handlePaletteChange}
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
