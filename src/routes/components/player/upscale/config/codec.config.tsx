import { Checkbox } from "@/components/ui/checkbox.component";
import Select from "@/components/ui/select.component";
import {
  FPS_OPTIONS,
  QUALITY_OPTIONS,
  VIDEO_CODEC_OPTIONS,
} from "@/config/settings/options.config";
import { ANIME4K_PRESETS } from "@/config/settings/presets.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { UpscalePrevCtrl } from "@/types/core/upscale.preview";
import { toLocaleKey } from "@/lib/locale/key.utils";
import { formatETA } from "@/lib/core/text/time.utils";
import type { PreviewFrame } from "@/types/core/upscale";
import { UpscalePreview } from "@/routes/components/player/preview/upscale.preview";
import { RealCUGAN } from "@/routes/components/player/realcugan.player";
import { RIFE } from "@/routes/components/player/rife.player";
import ShaderPicker from "@/routes/components/player/shader.player";

function CodecConfig({
  fpsValue,
  setFpsValue,
  t,
  videoCodec,
  setVideoCodec,
  estimate,
  upscaler,
  anime4kPreset,
  onPresetChange,
  suggestion,
  selectedShaders,
  setSelectedShaders,
  gpuBackend,
  temporalDenoise,
  setTemporalDenoise,
  preview,
  onPreviewZoom,
  quality,
  setQuality,
  gpuOptions,
  setGpuBackend,
}: {
  fpsValue: string;
  setFpsValue: (value: string) => void;
  t: ReturnType<typeof useI18n>["t"];
  videoCodec: string;
  setVideoCodec: (value: string) => void;
  estimate: { seconds: number } | null | undefined;
  upscaler: string;
  anime4kPreset: string;
  onPresetChange: (preset: string) => void;
  suggestion: { preset: string; reason: string } | null | undefined;
  selectedShaders: string[];
  setSelectedShaders: (value: string[]) => void;
  gpuBackend: string;
  temporalDenoise: boolean;
  setTemporalDenoise: (value: boolean) => void;
  preview: UpscalePrevCtrl;
  onPreviewZoom: (frame: PreviewFrame) => void;
  quality: string;
  setQuality: (value: string) => void;
  gpuOptions: { value: string; label: string }[];
  setGpuBackend: (value: string) => void;
}) {
  return (
    <>
      <Select
        value={fpsValue}
        onChange={setFpsValue}
        options={FPS_OPTIONS.map((o) => ({ ...o, label: t(toLocaleKey(o.label)) }))}
      />
      {fpsValue === "60i" && <RIFE />}
      <span className="windows95-text text-xs">{t("player.upscale.video.codec")}</span>
      <Select
        value={videoCodec}
        onChange={setVideoCodec}
        options={VIDEO_CODEC_OPTIONS.map((o) => ({ ...o, label: t(toLocaleKey(o.label)) }))}
      />
      {estimate && estimate.seconds > 0 && (
        <span className="text-hint text-xs">
          {t("player.upscale.estimated", { time: formatETA(estimate.seconds, t, "minute") })}
        </span>
      )}

      {upscaler === "anime4k" ? (
        <>
          <span className="windows95-text text-xs">{t("player.upscale.anime4k.mode")}</span>
          <Select
            value={anime4kPreset}
            onChange={onPresetChange}
            options={ANIME4K_PRESETS.map((p) => ({ ...p, label: t(toLocaleKey(p.label)) }))}
          />
          {suggestion && (
            <span className="text-hint text-xs">
              {t("player.upscale.suggested", {
                preset: t(
                  toLocaleKey(
                    ANIME4K_PRESETS.find((p) => p.value === suggestion.preset)?.label ??
                      suggestion.preset,
                  ),
                ),
                reason: t(toLocaleKey(`player.upscale.suggest.${suggestion.reason}`)),
              })}
            </span>
          )}
          <ShaderPicker
            value={selectedShaders}
            onChange={setSelectedShaders}
            gpuBackend={gpuBackend}
          />
          <label className="windows95-text flex cursor-pointer items-center gap-2 text-xs select-none">
            <Checkbox checked={temporalDenoise} onChange={setTemporalDenoise} />
            <span>{t("player.upscale.temporal.denoise")}</span>
          </label>
          <UpscalePreview preview={preview} onZoom={onPreviewZoom} />
        </>
      ) : (
        <>
          <span className="windows95-text text-xs">{t("player.upscale.quality")}</span>
          <Select
            value={quality}
            onChange={setQuality}
            options={QUALITY_OPTIONS.map((o) => ({ ...o, label: t(toLocaleKey(o.label)) }))}
          />

          {gpuOptions.length > 1 && (
            <>
              <span className="windows95-text text-xs">{t("player.upscale.codec")}</span>
              <Select value={gpuBackend} onChange={setGpuBackend} options={gpuOptions} />
            </>
          )}
          {upscaler === "realcugan" && <RealCUGAN />}
        </>
      )}
    </>
  );
}

export default CodecConfig;
