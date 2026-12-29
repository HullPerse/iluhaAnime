import type { BaseUIEvent } from "@base-ui/react/types";
import type { Dispatch, MouseEvent as ReactMouseEvent, RefObject, SetStateAction } from "react";

import type { useI18n } from "@/hooks/i18n.hook";
import type { PreviewFrame, UpscaleQueueItem } from "@/types/core/upscale";
import type { UpscalePrevCtrl } from "@/types/core/upscale.preview";

type UpscaleTab = "convert" | "upscale";

type UpscaleFfmpegStatus = "checking" | "downloading" | "missing" | "ok";

interface UpscaleConfigState {
  ffmpegOk: boolean;
  gpuEncoders: string[];
  defaultShaders: string[];
}

interface UpscaleSuggestion {
  preset: string;
  reason: string;
}

export interface UpscaleState {
  filePath: string;
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  activeTab: UpscaleTab;
  setActiveTab: Dispatch<SetStateAction<UpscaleTab>>;
  resolution: string;
  setResolution: Dispatch<SetStateAction<string>>;
  fpsValue: string;
  setFpsValue: Dispatch<SetStateAction<string>>;
  quality: string;
  setQuality: Dispatch<SetStateAction<string>>;
  videoCodec: string;
  setVideoCodec: Dispatch<SetStateAction<string>>;
  gpuBackend: string;
  setGpuBackend: Dispatch<SetStateAction<string>>;
  availableGpu: string[];
  setAvailableGpu: Dispatch<SetStateAction<string[]>>;
  upscaler: string;
  setUpscaler: Dispatch<SetStateAction<string>>;
  ffmpegStatus: UpscaleFfmpegStatus;
  setFfmpegStatus: Dispatch<SetStateAction<UpscaleFfmpegStatus>>;
  anime4kPreset: string;
  setAnime4kPreset: Dispatch<SetStateAction<string>>;
  selectedShaders: string[];
  setSelectedShaders: Dispatch<SetStateAction<string[]>>;
  temporalDenoise: boolean;
  setTemporalDenoise: Dispatch<SetStateAction<boolean>>;
  targetFormat: string;
  setTargetFormat: Dispatch<SetStateAction<string>>;
  copyStreams: boolean;
  setCopyStreams: Dispatch<SetStateAction<boolean>>;
  activeItemId: string | null;
  setActiveItemId: Dispatch<SetStateAction<string | null>>;
  localError: string | null;
  setLocalError: Dispatch<SetStateAction<string | null>>;
  zoomedIndex: number | null;
  setZoomedIndex: Dispatch<SetStateAction<number | null>>;
  zoomSignature: string;
  lastZoomSignatureRef: RefObject<string>;
  t: ReturnType<typeof useI18n>["t"];
  parseTitlesPlayer: boolean;
  preview: UpscalePrevCtrl;
  zoomedFrame: PreviewFrame | null;
  activeItem: UpscaleQueueItem | null;
  isInQueue: boolean;
  upscaleTitle: string;
  upscaleConfig: UpscaleConfigState | undefined;
  suggestion: UpscaleSuggestion | null | undefined;
  touchedPreset: RefObject<boolean>;
}

export interface UpscaleSetupResult {
  handlePresetChange: (preset: string) => void;
  resetState: () => void;
}

export interface UpscaleStartResult {
  handleStartUpscale: () => void;
  handleStartConvert: () => void;
  handleCancel: () => Promise<void>;
}

export interface UpscalePanelResult {
  handleAddToQueue: () => void;
  handleClose: () => void;
  showConfig: boolean;
  showProgress: boolean | null;
  gpuOptions: { value: string; label: string }[];
  handleClick: (e: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void;
  handleSetZoomedIndex: (frame: PreviewFrame) => void;
}

export interface UpscaleModalProps {
  state: UpscaleState;
  setup: UpscaleSetupResult;
  start: UpscaleStartResult;
  panel: UpscalePanelResult;
}
