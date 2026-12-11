import type { HwdecReload } from "@/types/player/resume";
import type { StreamTransitionSource, TransitionIntent } from "@/types/player/transition";
import type { HwdecMode } from "@/types/player/videoPlayer";

export interface PlayerTransportOptions {
  setFinished: (value: boolean) => void;
  setLoadingFile: (value: boolean) => void;
  streamNext: { goNext: (source: StreamTransitionSource) => Promise<void> };
  streaming: boolean;
  onCycleTrack: (kind: "audio" | "sub") => void;
  hwdecReloadRef: { current: HwdecReload | null };
  transitionRef: { current: TransitionIntent | null };
  loadEpochRef: { current: number };
}

export interface PlayerTransport {
  onPlay: () => void;
  onPause: () => void;
  onPlayPause: () => void;
  onFileNext: () => void;
  onFilePrev: () => void;
  onPlayIndex: (index: number) => Promise<void>;
  onVolume: (value: number) => void;
  onMute: () => void;
  onSpeed: (value: number) => void;
  handleHwdec: (mode: HwdecMode) => void;
  onSpeedStep: (direction: number) => void;
  onFrameStep: (forward: boolean) => void;
  onCycleSub: () => void;
  restart: () => void;
  close: () => void;
}
