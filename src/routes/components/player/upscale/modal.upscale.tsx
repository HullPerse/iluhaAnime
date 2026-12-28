import type { BaseUIEvent } from "@base-ui/react/types";
import type { MouseEvent as ReactMouseEvent } from "react";
import type { PreviewFrame } from "@/types/core/upscale";
import { Wand2 } from "lucide-react";
import { useState, useEffect, useCallback, useRef } from "react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { GPU_LABELS } from "@/config/settings/options.config";
import { ANIME4K_PRESETS } from "@/config/settings/presets.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { useUpscalePreview } from "@/hooks/player/upscale.preview.hook";
import { fileNameFromPath } from "@hullperse/hp_utils/media/parse";
import { formatParsedTitle } from "@/lib/player/player.title.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { withFallback } from "@hullperse/hp_utils/attempt";
import { invokeTyped, invokeValidated } from "@/lib/core/system/invoke.utils";
import {
  Anime4kShadersSchema,
  GpuEncodersSchema,
  UpscaleSuggestSchema,
} from "@/schemas/upscale.schema";
import { settingsAtoms } from "@/store/settings.store";
import { addConvertItem, addUpscaleItem, cancelUpscale, upscaleItems } from "@/store/upscale.store";
import type { UpscaleConfig, ConvertConfig } from "@/types/core/upscale";

import { PreviewZoom } from "@/routes/components/player/preview/zoom.preview";
import UpscaleConfigView from "@/routes/components/player/upscale/config.view.upscale";
import { UpscaleProgressPanel } from "@/routes/components/player/upscale/progress.upscale";
import { UpscaleStatusPanels } from "@/routes/components/player/upscale/status.upscale";

import { parseUpscaleFps } from "@/lib/player/upscale.fps.utils";
import { zoomedFrameAt, framePager } from "@/lib/player/upscale.modal.utils";

function UpscalePlayer({
  filePath,
  onDone,
  exists = true,
}: {
  filePath: string;
  onDone?: () => void;
  exists?: boolean;
}) {
  const {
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
  } = useLogicPart2({ filePath });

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

  const handleStartUpscale = useCallback<() => void>(() => {
    const noop = resolution === "original" && !fpsValue;

    if (noop) {
      setLocalError(t("player.upscale.select.resolution"));

      return;
    }

    setLocalError(null);

    const [w, h] = resolution === "original" ? [0, 0] : resolution.split("x").map(Number);
    const interpolate = fpsValue === "60i";
    const fps = parseUpscaleFps(fpsValue);
    const config: UpscaleConfig = {
      width: w,
      height: h,
      targetFps: fps,
      interpolate,
      quality,
      gpuBackend,
      videoCodec,
      aiUpscaler: upscaler === "ffmpeg" ? null : upscaler,
      selectedShaders: upscaler === "anime4k" ? selectedShaders : undefined,
      temporalDenoise: upscaler === "anime4k" ? temporalDenoise : undefined,
    };
    const id = addUpscaleItem(filePath, fileNameFromPath(filePath), config);
    setActiveItemId(id);
    setOpen(false);
    resetState();
  }, [
    filePath,
    resolution,
    fpsValue,
    quality,
    gpuBackend,
    videoCodec,
    upscaler,
    selectedShaders,
    temporalDenoise,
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

  const {
    handleAddToQueue,
    handleClose,
    showConfig,
    showProgress,
    gpuOptions,
    handleClick,
    handleSetZoomedIndex,
  } = useLogicPart1({
    activeTab,
    resolution,
    fpsValue,
    quality,
    gpuBackend,
    videoCodec,
    upscaler,
    selectedShaders,
    temporalDenoise,
    filePath,
    targetFormat,
    copyStreams,
    setOpen,
    resetState,
    activeItem,
    activeItemId,
    availableGpu,
    setZoomedIndex,
    preview,
  });

  return (
    <>
      <renderParts.part1
        handleClick={handleClick}
        isInQueue={isInQueue}
        t={t}
        upscaleTitle={upscaleTitle}
        exists={exists}
      />

      <renderParts.part2
        open={open}
        zoomedFrame={zoomedFrame}
        t={t}
        activeTab={activeTab}
        parseTitlesPlayer={parseTitlesPlayer}
        filePath={filePath}
        handleClose={handleClose}
        setZoomedIndex={setZoomedIndex}
        preview={preview}
        zoomedIndex={zoomedIndex}
        showConfig={showConfig}
        setActiveTab={setActiveTab}
        resolution={resolution}
        setResolution={setResolution}
        upscaler={upscaler}
        setUpscaler={setUpscaler}
        quality={quality}
        setQuality={setQuality}
        videoCodec={videoCodec}
        setVideoCodec={setVideoCodec}
        fpsValue={fpsValue}
        setFpsValue={setFpsValue}
        gpuBackend={gpuBackend}
        setGpuBackend={setGpuBackend}
        gpuOptions={gpuOptions}
        anime4kPreset={anime4kPreset}
        handlePresetChange={handlePresetChange}
        selectedShaders={selectedShaders}
        setSelectedShaders={setSelectedShaders}
        temporalDenoise={temporalDenoise}
        setTemporalDenoise={setTemporalDenoise}
        suggestion={suggestion}
        ffmpegStatus={ffmpegStatus}
        setFfmpegStatus={setFfmpegStatus}
        targetFormat={targetFormat}
        setTargetFormat={setTargetFormat}
        copyStreams={copyStreams}
        setCopyStreams={setCopyStreams}
        handleSetZoomedIndex={handleSetZoomedIndex}
        handleAddToQueue={handleAddToQueue}
        handleStartUpscale={handleStartUpscale}
        handleStartConvert={handleStartConvert}
        showProgress={showProgress}
        activeItem={activeItem}
        handleCancel={handleCancel}
        localError={localError}
      />
    </>
  );
}

export default UpscalePlayer;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  handleClick,
  isInQueue,
  t,
  upscaleTitle,
  exists,
}: {
  handleClick: (
    e: import("../../../../../node_modules/@base-ui/react/types/index").BaseUIEvent<
      React.MouseEvent<HTMLButtonElement, MouseEvent>
    >,
  ) => void;
  isInQueue: boolean;
  t: ReturnType<typeof useI18n>["t"];
  upscaleTitle: string;
  exists: boolean;
}) {
  return (
    <Button
      size="icon"
      className="h-4 w-4"
      onClick={handleClick}
      hint={isInQueue ? t("player.upscale.in.queue") : upscaleTitle}
      disabled={!exists || isInQueue}
    >
      <Wand2 className="size-3" />
    </Button>
  );
}

function renderPart2({
  open,
  zoomedFrame,
  t,
  activeTab,
  parseTitlesPlayer,
  filePath,
  handleClose,
  setZoomedIndex,
  preview,
  zoomedIndex,
  showConfig,
  setActiveTab,
  resolution,
  setResolution,
  upscaler,
  setUpscaler,
  quality,
  setQuality,
  videoCodec,
  setVideoCodec,
  fpsValue,
  setFpsValue,
  gpuBackend,
  setGpuBackend,
  gpuOptions,
  anime4kPreset,
  handlePresetChange,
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
  handleSetZoomedIndex,
  handleAddToQueue,
  handleStartUpscale,
  handleStartConvert,
  showProgress,
  activeItem,
  handleCancel,
  localError,
}: {
  open: boolean;
  zoomedFrame: import("@/types/core/upscale").PreviewFrame | null;
  t: ReturnType<typeof useI18n>["t"];
  activeTab: "convert" | "upscale";
  parseTitlesPlayer: boolean;
  filePath: string;
  handleClose: () => void;
  setZoomedIndex: React.Dispatch<React.SetStateAction<number | null>>;
  preview: import("@/types/core/upscale.preview").UpscalePrevCtrl;
  zoomedIndex: number | null;
  showConfig: boolean;
  setActiveTab: React.Dispatch<React.SetStateAction<"convert" | "upscale">>;
  resolution: string;
  setResolution: React.Dispatch<React.SetStateAction<string>>;
  upscaler: string;
  setUpscaler: React.Dispatch<React.SetStateAction<string>>;
  quality: string;
  setQuality: React.Dispatch<React.SetStateAction<string>>;
  videoCodec: string;
  setVideoCodec: React.Dispatch<React.SetStateAction<string>>;
  fpsValue: string;
  setFpsValue: React.Dispatch<React.SetStateAction<string>>;
  gpuBackend: string;
  setGpuBackend: React.Dispatch<React.SetStateAction<string>>;
  gpuOptions: { value: string; label: string }[];
  anime4kPreset: string;
  handlePresetChange: (preset: string) => void;
  selectedShaders: string[];
  setSelectedShaders: React.Dispatch<React.SetStateAction<string[]>>;
  temporalDenoise: boolean;
  setTemporalDenoise: React.Dispatch<React.SetStateAction<boolean>>;
  suggestion: { preset: string; reason: string } | null | undefined;
  ffmpegStatus: "checking" | "downloading" | "missing" | "ok";
  setFfmpegStatus: React.Dispatch<
    React.SetStateAction<"checking" | "downloading" | "missing" | "ok">
  >;
  targetFormat: string;
  setTargetFormat: React.Dispatch<React.SetStateAction<string>>;
  copyStreams: boolean;
  setCopyStreams: React.Dispatch<React.SetStateAction<boolean>>;
  handleSetZoomedIndex: (frame: import("@/types/core/upscale").PreviewFrame) => void;
  handleAddToQueue: () => void;
  handleStartUpscale: () => void;
  handleStartConvert: () => void;
  showProgress: boolean | null;
  activeItem: import("@/types/core/upscale").UpscaleQueueItem | null;
  handleCancel: () => Promise<void>;
  localError: string | null;
}) {
  return (
    open && (
      <Modal
        header={
          zoomedFrame
            ? `${Math.round(zoomedFrame.timestamp)}s`
            : `${t(activeTab === "upscale" ? "player.tab.upscale" : "player.tab.convert")}: ${parseTitlesPlayer ? formatParsedTitle(filePath, t) : fileNameFromPath(filePath)}`
        }
        onClose={handleClose}
        onBack={zoomedFrame ? () => setZoomedIndex(null) : undefined}
        pager={framePager(preview.frames, zoomedIndex, t("common.frames"), setZoomedIndex)}
        className="min-w-xl"
      >
        {zoomedFrame ? (
          <PreviewZoom frame={zoomedFrame} />
        ) : (
          <>
            {showConfig && (
              <UpscaleConfigView
                filePath={filePath}
                activeTab={activeTab}
                onTabChange={setActiveTab}
                resolution={resolution}
                onResolution={setResolution}
                upscaler={upscaler}
                onUpscaler={setUpscaler}
                quality={quality}
                onQuality={setQuality}
                videoCodec={videoCodec}
                onVideoCodec={setVideoCodec}
                fpsValue={fpsValue}
                onFpsValue={setFpsValue}
                gpuBackend={gpuBackend}
                onGpuBackend={setGpuBackend}
                gpuOptions={gpuOptions}
                anime4kPreset={anime4kPreset}
                onPresetChange={handlePresetChange}
                selectedShaders={selectedShaders}
                onShaders={setSelectedShaders}
                temporalDenoise={temporalDenoise}
                onTemporalDenoise={setTemporalDenoise}
                suggestion={suggestion ?? null}
                ffmpegStatus={ffmpegStatus}
                onFfmpegStatus={setFfmpegStatus}
                targetFormat={targetFormat}
                onTargetFormat={setTargetFormat}
                copyStreams={copyStreams}
                onCopyStreams={setCopyStreams}
                preview={preview}
                onPreviewZoom={handleSetZoomedIndex}
                onCancel={handleClose}
                onQueue={handleAddToQueue}
                onStartUpscale={handleStartUpscale}
                onStartConvert={handleStartConvert}
              />
            )}

            {showProgress && activeItem && (
              <UpscaleProgressPanel activeItem={activeItem} onCancel={handleCancel} />
            )}

            <UpscaleStatusPanels
              localError={localError}
              activeItem={activeItem}
              onClose={handleClose}
            />
          </>
        )}
      </Modal>
    )
  );
}

function useLogicPart1({
  activeTab,
  resolution,
  fpsValue,
  quality,
  gpuBackend,
  videoCodec,
  upscaler,
  selectedShaders,
  temporalDenoise,
  filePath,
  targetFormat,
  copyStreams,
  setOpen,
  resetState,
  activeItem,
  activeItemId,
  availableGpu,
  setZoomedIndex,
  preview,
}: {
  activeTab: "convert" | "upscale";
  resolution: string;
  fpsValue: string;
  quality: string;
  gpuBackend: string;
  videoCodec: string;
  upscaler: string;
  selectedShaders: string[];
  temporalDenoise: boolean;
  filePath: string;
  targetFormat: string;
  copyStreams: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  resetState: () => void;
  activeItem: import("@/types/core/upscale").UpscaleQueueItem | null;
  activeItemId: string | null;
  availableGpu: string[];
  setZoomedIndex: React.Dispatch<React.SetStateAction<number | null>>;
  preview: import("@/types/core/upscale.preview").UpscalePrevCtrl;
}) {
  const handleAddToQueue = useCallback<() => void>(() => {
    if (activeTab === "upscale") {
      const [w, h] = resolution === "original" ? [0, 0] : resolution.split("x").map(Number);
      const interpolate = fpsValue === "60i";
      const fps = parseUpscaleFps(fpsValue);
      const config: UpscaleConfig = {
        width: w,
        height: h,
        targetFps: fps,
        interpolate,
        quality,
        gpuBackend,
        videoCodec,
        aiUpscaler: upscaler === "ffmpeg" ? null : upscaler,
        selectedShaders: upscaler === "anime4k" ? selectedShaders : undefined,
        temporalDenoise: upscaler === "anime4k" ? temporalDenoise : undefined,
      };
      addUpscaleItem(filePath, fileNameFromPath(filePath), config);
    } else {
      const config: ConvertConfig = {
        targetFormat,
        copyStreams,
      };
      addConvertItem(filePath, fileNameFromPath(filePath), config);
    }

    setOpen(false);
    resetState();
  }, [
    activeTab,
    filePath,
    resolution,
    fpsValue,
    quality,
    gpuBackend,
    videoCodec,
    upscaler,
    selectedShaders,
    temporalDenoise,
    targetFormat,
    copyStreams,
    resetState,
    setOpen,
  ]);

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

function useLogicPart2({ filePath }: { filePath: string }) {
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
