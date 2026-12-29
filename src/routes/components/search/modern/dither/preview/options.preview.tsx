import type { DitherRGB } from "@/types/graphics/dither";
import { Button } from "@/components/ui/button.component";
import Slider from "@/components/ui/range.component";
import {
  DITHER_MATRIX_LABELS,
  DITHER_MODE_LABELS,
  DITHER_PRESETS,
  DITHER_PRESET_LABELS,
} from "@/config/graphics/dither.config";
import { useI18n } from "@/hooks/i18n.hook";
import type {
  DitherEffectOptions,
  DitherMatrix,
  DitherMode,
  DitherPresetId,
} from "@/types/graphics/dither";
import DitherControls from "@/routes/components/search/modern/dither/preview/controls.preview";
import { PalettePresetStrip } from "@/routes/components/search/modern/dither/preview/palette.preset.preview";
import { PaletteSwatchStrip } from "@/routes/components/search/modern/dither/preview/palette.swatch.preview";

function PreviewOptions({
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

export default PreviewOptions;
