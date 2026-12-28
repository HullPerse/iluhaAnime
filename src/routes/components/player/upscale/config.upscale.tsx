import { Checkbox } from "@/components/ui/checkbox.component";
import Select from "@/components/ui/select.component";
import {
  FORMAT_OPTIONS,
  FPS_OPTIONS,
  QUALITY_OPTIONS,
  RESOLUTIONS,
  UPSCALER_OPTIONS,
  VIDEO_CODEC_OPTIONS,
} from "@/config/settings/options.config";
import { ANIME4K_PRESETS } from "@/config/settings/presets.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import type { UpscalePrevCtrl } from "@/types/core/upscale.preview";
import { toLocaleKey } from "@/lib/locale/key.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { withFallback } from "@hullperse/hp_utils/attempt";
import { invokeValidated } from "@/lib/core/system/invoke.utils";
import { UpscaleTimeSchema } from "@/schemas/upscale.schema";
import { formatETA } from "@/lib/core/text/time.utils";
import { parseUpscaleFps } from "@/lib/player/upscale.fps.utils";
import type { PreviewFrame } from "@/types/core/upscale";

import FFMPEG from "@/routes/components/player/ffmpeg.player";
import { UpscalePreview } from "@/routes/components/player/preview/upscale.preview";
import { RealCUGAN } from "@/routes/components/player/realcugan.player";
import { RIFE } from "@/routes/components/player/rife.player";
import ShaderPicker from "@/routes/components/player/shader.player";

export function UpscaleConfigPanel({
  filePath,
  activeTab,
  resolution,
  setResolution,
  upscaler,
  setUpscaler,
  fpsValue,
  setFpsValue,
  quality,
  setQuality,
  videoCodec,
  setVideoCodec,
  gpuBackend,
  setGpuBackend,
  gpuOptions,
  anime4kPreset,
  onPresetChange,
  selectedShaders,
  setSelectedShaders,
  temporalDenoise,
  setTemporalDenoise,
  suggestion,
  ffmpegStatus,
  setFfmpegStatus,
  targetFormat,
  setTargetFormat,
  copyStreams,
  setCopyStreams,
  preview,
  onPreviewZoom,
}: {
  filePath: string;
  activeTab: "upscale" | "convert";
  resolution: string;
  setResolution: (value: string) => void;
  upscaler: string;
  setUpscaler: (value: string) => void;
  fpsValue: string;
  setFpsValue: (value: string) => void;
  quality: string;
  setQuality: (value: string) => void;
  videoCodec: string;
  setVideoCodec: (value: string) => void;
  gpuBackend: string;
  setGpuBackend: (value: string) => void;
  gpuOptions: { value: string; label: string }[];
  anime4kPreset: string;
  onPresetChange: (preset: string) => void;
  selectedShaders: string[];
  setSelectedShaders: (value: string[]) => void;
  temporalDenoise: boolean;
  setTemporalDenoise: (value: boolean) => void;
  suggestion: { preset: string; reason: string } | null | undefined;
  ffmpegStatus: "checking" | "ok" | "missing" | "downloading";
  setFfmpegStatus: (status: "checking" | "ok" | "missing" | "downloading") => void;
  targetFormat: string;
  setTargetFormat: (value: string) => void;
  copyStreams: boolean;
  setCopyStreams: (value: boolean) => void;
  preview: UpscalePrevCtrl;
  onPreviewZoom: (frame: PreviewFrame) => void;
}) {
  const { t } = useI18n();
  const [w, h] = resolution === "original" ? [0, 0] : resolution.split("x").map(Number);
  const targetFps = parseUpscaleFps(fpsValue);
  const { data: estimate } = useAppQuery("static", {
    queryKey: queryKeys.upscaleEstimate(filePath, [
      resolution,
      fpsValue,
      quality,
      gpuBackend,
      videoCodec,
      upscaler,
      anime4kPreset,
      String(selectedShaders),
      String(temporalDenoise),
      String(w),
      String(h),
      String(targetFps),
    ]),
    queryFn: () =>
      withFallback(
        invokeValidated("estimate_upscale_time", UpscaleTimeSchema, {
          aiUpscaler: upscaler === "ffmpeg" ? null : upscaler,
          gpuBackend,
          height: h,
          inputPath: filePath,
          interpolate: fpsValue === "60i",
          quality,
          selectedShaders: upscaler === "anime4k" ? selectedShaders : undefined,
          targetFps,
          temporalDenoise: upscaler === "anime4k" ? temporalDenoise : undefined,
          videoCodec,
          width: w,
        }),
        null,
      ),
  });

  if (activeTab === "convert") {
    return (
      <div className="flex flex-col gap-2 pt-2">
        <span className="windows95-text text-xs">{t("player.upscale.target.format")}</span>
        <Select value={targetFormat} onChange={setTargetFormat} options={FORMAT_OPTIONS} />

        <label className="windows95-text flex cursor-pointer items-center gap-2 text-xs select-none">
          <Checkbox checked={copyStreams} onChange={setCopyStreams} />
          <span>{t("player.upscale.copy.streams")}</span>
        </label>

        {!copyStreams && (
          <span className="windows95-text text-hint text-xs">{t("player.upscale.reencode")}</span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 pt-2">
      <renderParts.part1
        t={t}
        resolution={resolution}
        setResolution={setResolution}
        upscaler={upscaler}
        setUpscaler={setUpscaler}
        ffmpegStatus={ffmpegStatus}
        setFfmpegStatus={setFfmpegStatus}
      />
      <renderParts.part2
        fpsValue={fpsValue}
        setFpsValue={setFpsValue}
        t={t}
        videoCodec={videoCodec}
        setVideoCodec={setVideoCodec}
        estimate={estimate}
        upscaler={upscaler}
        anime4kPreset={anime4kPreset}
        onPresetChange={onPresetChange}
        suggestion={suggestion}
        selectedShaders={selectedShaders}
        setSelectedShaders={setSelectedShaders}
        gpuBackend={gpuBackend}
        temporalDenoise={temporalDenoise}
        setTemporalDenoise={setTemporalDenoise}
        preview={preview}
        onPreviewZoom={onPreviewZoom}
        quality={quality}
        setQuality={setQuality}
        gpuOptions={gpuOptions}
        setGpuBackend={setGpuBackend}
      />
    </div>
  );
}

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  t,
  resolution,
  setResolution,
  upscaler,
  setUpscaler,
  ffmpegStatus,
  setFfmpegStatus,
}: {
  t: ReturnType<typeof useI18n>["t"];
  resolution: string;
  setResolution: (value: string) => void;
  upscaler: string;
  setUpscaler: (value: string) => void;
  ffmpegStatus: "checking" | "downloading" | "missing" | "ok";
  setFfmpegStatus: (status: "checking" | "downloading" | "missing" | "ok") => void;
}) {
  return (
    <>
      <span className="windows95-text text-xs">{t("player.upscale.resolution")}</span>
      <Select
        value={resolution}
        onChange={setResolution}
        options={RESOLUTIONS.map((o) => ({ ...o, label: t(toLocaleKey(o.label)) }))}
      />

      <span className="windows95-text text-xs">{t("player.upscale.upscaler")}</span>
      <Select
        value={upscaler}
        onChange={setUpscaler}
        options={UPSCALER_OPTIONS.map((o) => ({ ...o, label: t(toLocaleKey(o.label)) }))}
      />
      {upscaler === "ffmpeg" && <FFMPEG status={ffmpegStatus} setStatus={setFfmpegStatus} />}

      {upscaler === "anime4k" && (
        <span className="windows95-text text-xs">{t("player.upscale.requires.vulkan")}</span>
      )}

      <span className="windows95-text text-xs">{t("player.upscale.fps")}</span>
    </>
  );
}

function renderPart2({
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
  preview: import("@/types/core/upscale.preview").UpscalePrevCtrl;
  onPreviewZoom: (frame: import("@/types/core/upscale").PreviewFrame) => void;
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
