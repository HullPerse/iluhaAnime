import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import type { UpscalePrevCtrl } from "@/types/core/upscale.preview";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { withFallback } from "@hullperse/hp_utils/attempt";
import { invokeValidated } from "@/lib/core/system/invoke.utils";
import { UpscaleTimeSchema } from "@/schemas/upscale.schema";
import { parseUpscaleFps } from "@/lib/player/upscale.fps.utils";
import type { PreviewFrame } from "@/types/core/upscale";
import ConvertUpscaleTab from "@/routes/components/player/upscale/convert.upscale";
import OutputConfig from "@/routes/components/player/upscale/config/output.config";
import CodecConfig from "@/routes/components/player/upscale/config/codec.config";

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
      <ConvertUpscaleTab
        targetFormat={targetFormat}
        setTargetFormat={setTargetFormat}
        copyStreams={copyStreams}
        setCopyStreams={setCopyStreams}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2 pt-2">
      <OutputConfig
        t={t}
        resolution={resolution}
        setResolution={setResolution}
        upscaler={upscaler}
        setUpscaler={setUpscaler}
        ffmpegStatus={ffmpegStatus}
        setFfmpegStatus={setFfmpegStatus}
      />
      <CodecConfig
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
