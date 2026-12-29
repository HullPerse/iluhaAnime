import type { DitherRGB } from "@/types/graphics/dither";
import { useI18n } from "@/hooks/i18n.hook";
import type { DitherEffectOptions, DitherPresetId } from "@/types/graphics/dither";
import PreviewOptions from "@/routes/components/search/modern/dither/preview/options.preview";
import PreviewActions from "@/routes/components/search/modern/dither/preview/actions.preview";

function PreviewPanel({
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
  applyPreset: (id: DitherPresetId) => void;
  presetId: DitherPresetId;
  patchOptions: (partial: Partial<DitherEffectOptions>) => void;
  options: DitherEffectOptions;
  handlePatchOptions: () => void;
  handleClick: () => void;
  handleChange: (palette: DitherRGB[]) => void;
  handlePick: (palette: DitherRGB[]) => void;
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
      <PreviewOptions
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
      <PreviewActions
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

export default PreviewPanel;
