import type { BaseUIEvent } from "@base-ui/react/types";
import type { MouseEvent as ReactMouseEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { GPU_LABELS } from "@/config/settings/options.config";
import { ANIME4K_PRESETS } from "@/config/settings/presets.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { useUpscalePreview } from "@/hooks/player/upscale.preview.hook";
import { withFallback } from "@hullperse/hp_utils/attempt";
import { fileNameFromPath } from "@hullperse/hp_utils/media/parse";
import { useCell } from "@hullperse/hp_utils/react";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { invokeTyped, invokeValidated } from "@/lib/core/system/invoke.utils";
import { parseUpscaleFps } from "@/lib/player/upscale.fps.utils";
import { zoomedFrameAt } from "@/lib/player/upscale.modal.utils";
import {
  Anime4kShadersSchema,
  GpuEncodersSchema,
  UpscaleSuggestSchema,
} from "@/schemas/upscale.schema";
import { settingsAtoms } from "@/store/settings.store";
import { addConvertItem, addUpscaleItem, cancelUpscale, upscaleItems } from "@/store/upscale.store";
import type { ConvertConfig, PreviewFrame, UpscaleConfig } from "@/types/core/upscale";
import type {
  UpscalePanelResult,
  UpscaleSetupResult,
  UpscaleStartResult,
  UpscaleState,
} from "@/types/core/upscale/modal";

export function useUpscaleState({ filePath }: { filePath: string }): UpscaleState {
  const [open, setOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"upscale" | "convert">("upscale");
  const [resolution, setResolution] = useState<string>("original");
  const [fpsValue, setFpsValue] = useState<string>("");
  const [quality, setQuality] = useState<string>("ultrafast");
  const [videoCodec, setVideoCodec] = useState<string>("h264");
  const [gpuBackend, setGpuBackend] = useState<string>("cpu");
  const [availableGpu, setAvailableGpu] = useState<string[]>(["cpu"]);
  const [upscaler, setUpscaler] = useState<string>("ffmpeg");
  const [ffmpegStatus, setFfmpegStatus] = useState<"checking" | "ok" | "missing" | "downloading">(
    "checking",
  );
  const [anime4kPreset, setAnime4kPreset] = useState<string>("lightning");
  const [selectedShaders, setSelectedShaders] = useState<string[]>([]);
  const [temporalDenoise, setTemporalDenoise] = useState<boolean>(false);
  const [targetFormat, setTargetFormat] = useState<string>("mp4");
  const [copyStreams, setCopyStreams] = useState<boolean>(true);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [zoomedIndex, setZoomedIndex] = useState<number | null>(null);
  const zoomSignature = JSON.stringify([resolution, selectedShaders, temporalDenoise]);
  const lastZoomSignatureRef = useRef<string>(zoomSignature);

  const { t } = useI18n();

  const parseTitlesPlayer = useCell(settingsAtoms.parseTitlesPlayer);

  const preview = useUpscalePreview({ filePath, resolution, selectedShaders, temporalDenoise });
  const zoomedFrame = zoomedFrameAt(preview.frames, zoomedIndex);

  const items = useCell(upscaleItems);
  const activeItem = activeItemId ? (items.find((i) => i.id === activeItemId) ?? null) : null;

  const isInQueue = items.some(
    (i) => i.filePath === filePath && (i.status === "queued" || i.status === "processing"),
  );
  const upscaleTitle = useKeybindTitle(t("player.upscale.title"), "tree.upscale");

  const { data: upscaleConfig } = useAppQuery("static", {
    queryKey: queryKeys.upscaleConfig(),
    queryFn: async () => {
      const [ffmpegOk, gpuEncoders, defaultShaders] = await Promise.all([
        withFallback(invokeTyped<boolean>("check_ffprobe"), false),
        withFallback(invokeValidated("check_gpu_encoders", GpuEncodersSchema), ["cpu"]),
        withFallback(invokeValidated("default_anime4k_shaders", Anime4kShadersSchema), []),
      ]);

      return { ffmpegOk, gpuEncoders, defaultShaders };
    },
    enabled: open,
  });
  const { data: suggestion } = useAppQuery("static", {
    queryKey: queryKeys.upscaleSuggest(filePath),
    queryFn: () =>
      withFallback(
        invokeValidated("suggest_upscale_preset", UpscaleSuggestSchema, {
          inputPath: filePath,
        }),
        null,
      ),
    enabled: open,
  });

  const touchedPreset = useRef<boolean>(false);

  return {
    filePath,
    open,
    setOpen,
    activeTab,
    setActiveTab,
    resolution,
    setResolution,
    fpsValue,
    setFpsValue,
    quality,
    setQuality,
    videoCodec,
    setVideoCodec,
    gpuBackend,
    setGpuBackend,
    availableGpu,
    setAvailableGpu,
    upscaler,
    setUpscaler,
    ffmpegStatus,
    setFfmpegStatus,
    anime4kPreset,
    setAnime4kPreset,
    selectedShaders,
    setSelectedShaders,
    temporalDenoise,
    setTemporalDenoise,
    targetFormat,
    setTargetFormat,
    copyStreams,
    setCopyStreams,
    activeItemId,
    setActiveItemId,
    localError,
    setLocalError,
    zoomedIndex,
    setZoomedIndex,
    zoomSignature,
    lastZoomSignatureRef,
    t,
    parseTitlesPlayer,
    preview,
    zoomedFrame,
    activeItem,
    isInQueue,
    upscaleTitle,
    upscaleConfig,
    suggestion,
    touchedPreset,
  };
}

export function useUpscaleSetup(
  state: UpscaleState,
  onDone: (() => void) | undefined,
): UpscaleSetupResult {
  const {
    availableGpu,
    setAnime4kPreset,
    setQuality,
    setSelectedShaders,
    setGpuBackend,
    touchedPreset,
    upscaleConfig,
    setFfmpegStatus,
    setAvailableGpu,
    upscaler,
    suggestion,
    anime4kPreset,
    activeItem,
    lastZoomSignatureRef,
    zoomSignature,
    setZoomedIndex,
    setActiveItemId,
    setLocalError,
  } = state;

  const applyPresetData = useCallback<(data: (typeof ANIME4K_PRESETS)[number]) => void>(
    (data: (typeof ANIME4K_PRESETS)[number]) => {
      setAnime4kPreset(data.value);
      setQuality(data.quality);
      setSelectedShaders(data.shaders);

      if (data.gpuBackend === "gpu") {
        setGpuBackend((prev) => {
          if (prev !== "cpu") return prev;

          return availableGpu.find((b) => b !== "cpu") || "cpu";
        });
      } else {
        setGpuBackend("cpu");
      }
    },
    [availableGpu, setSelectedShaders, setGpuBackend, setAnime4kPreset, setQuality],
  );

  const handlePresetChange = useCallback<(preset: string) => void>(
    (preset: string) => {
      touchedPreset.current = true;
      const data = ANIME4K_PRESETS.find((p) => p.value === preset);

      if (data) applyPresetData(data);
    },
    [applyPresetData, touchedPreset],
  );

  useEffect(() => {
    if (!upscaleConfig) return;
    setFfmpegStatus(upscaleConfig.ffmpegOk ? "ok" : "missing");
    setAvailableGpu(upscaleConfig.gpuEncoders);
    setSelectedShaders(upscaleConfig.defaultShaders);
    const backends = upscaleConfig.gpuEncoders;

    if (backends.length > 0 && backends[0] === "cpu") {
      setGpuBackend(backends.length > 1 ? backends[1] : "cpu");
    }
  }, [upscaleConfig, setSelectedShaders, setAvailableGpu, setGpuBackend, setFfmpegStatus]);

  useEffect(() => {
    if (upscaler !== "anime4k") return;
    const wanted = !touchedPreset.current && suggestion ? suggestion.preset : anime4kPreset;
    const data = ANIME4K_PRESETS.find((p) => p.value === wanted);

    if (data) applyPresetData(data);
  }, [upscaler, anime4kPreset, suggestion, applyPresetData, touchedPreset]);

  useEffect(() => {
    if (activeItem?.status === "done") onDone?.();
  }, [activeItem?.status, onDone]);

  useEffect(() => {
    if (lastZoomSignatureRef.current === zoomSignature) return;
    lastZoomSignatureRef.current = zoomSignature;
    setZoomedIndex(null);
  }, [zoomSignature, lastZoomSignatureRef, setZoomedIndex]);

  const resetState = useCallback<() => void>(() => {
    setActiveItemId(null);
    setLocalError(null);
    setZoomedIndex(null);
  }, [setZoomedIndex, setLocalError, setActiveItemId]);

  return { handlePresetChange, resetState };
}

function buildUpscaleConfig(state: UpscaleState): UpscaleConfig {
  const {
    resolution,
    fpsValue,
    quality,
    gpuBackend,
    videoCodec,
    upscaler,
    selectedShaders,
    temporalDenoise,
  } = state;
  const [w, h] = resolution === "original" ? [0, 0] : resolution.split("x").map(Number);

  return {
    width: w,
    height: h,
    targetFps: parseUpscaleFps(fpsValue),
    interpolate: fpsValue === "60i",
    quality,
    gpuBackend,
    videoCodec,
    aiUpscaler: upscaler === "ffmpeg" ? null : upscaler,
    selectedShaders: upscaler === "anime4k" ? selectedShaders : undefined,
    temporalDenoise: upscaler === "anime4k" ? temporalDenoise : undefined,
  };
}

export function useUpscaleStart(state: UpscaleState, resetState: () => void): UpscaleStartResult {
  const {
    filePath,
    resolution,
    fpsValue,
    t,
    targetFormat,
    copyStreams,
    setLocalError,
    setActiveItemId,
    setOpen,
  } = state;

  const handleStartUpscale = useCallback<() => void>(() => {
    const noop = resolution === "original" && !fpsValue;

    if (noop) {
      setLocalError(t("player.upscale.select.resolution"));

      return;
    }

    setLocalError(null);

    const id = addUpscaleItem(filePath, fileNameFromPath(filePath), buildUpscaleConfig(state));
    setActiveItemId(id);
    setOpen(false);
    resetState();
  }, [
    filePath,
    resolution,
    fpsValue,
    state,
    t,
    resetState,
    setLocalError,
    setActiveItemId,
    setOpen,
  ]);

  const handleStartConvert = useCallback<() => void>(() => {
    setLocalError(null);

    const config: ConvertConfig = {
      targetFormat,
      copyStreams,
    };
    const id = addConvertItem(filePath, fileNameFromPath(filePath), config);
    setActiveItemId(id);
    setOpen(false);
    resetState();
  }, [filePath, targetFormat, copyStreams, resetState, setLocalError, setActiveItemId, setOpen]);

  const handleCancel = useCallback<() => Promise<void>>(async () => {
    await cancelUpscale();
  }, []);

  return { handleStartUpscale, handleStartConvert, handleCancel };
}

export function useUpscalePanel(state: UpscaleState, resetState: () => void): UpscalePanelResult {
  const {
    activeTab,
    filePath,
    targetFormat,
    copyStreams,
    setOpen,
    activeItem,
    activeItemId,
    availableGpu,
    preview,
    setZoomedIndex,
  } = state;

  const handleAddToQueue = useCallback<() => void>(() => {
    if (activeTab === "upscale") {
      addUpscaleItem(filePath, fileNameFromPath(filePath), buildUpscaleConfig(state));
    } else {
      const config: ConvertConfig = {
        targetFormat,
        copyStreams,
      };
      addConvertItem(filePath, fileNameFromPath(filePath), config);
    }

    setOpen(false);
    resetState();
  }, [activeTab, filePath, targetFormat, copyStreams, state, resetState, setOpen]);

  const handleClose = useCallback<() => void>(() => {
    if (activeItem?.status === "processing") return;
    setOpen(false);
    resetState();
  }, [activeItem?.status, resetState, setOpen]);

  const showConfig = !activeItemId;
  const showProgress =
    activeItem && (activeItem.status === "queued" || activeItem.status === "processing");

  const gpuOptions = availableGpu.map((b) => ({
    value: b,
    label: GPU_LABELS[b] || b,
  }));

  const handleClick = useCallback<
    (e: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void
  >(
    (e) => {
      e.stopPropagation();
      setOpen(true);
    },
    [setOpen],
  );
  const handleSetZoomedIndex = useCallback<(frame: PreviewFrame) => void>(
    (frame) => setZoomedIndex(preview.frames.indexOf(frame)),
    [setZoomedIndex, preview],
  );

  return {
    handleAddToQueue,
    handleClose,
    showConfig,
    showProgress,
    gpuOptions,
    handleClick,
    handleSetZoomedIndex,
  };
}
