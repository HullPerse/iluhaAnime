import type { RefObject } from "react";
import type { StreamRouteGuard } from "@/types/player/stream.route";
import type { HwdecReload } from "@/types/player/resume";
import type { TransitionIntent } from "@/types/player/transition";
import type { StreamOpen, WatchState } from "@/types/player/video.player";

export interface FinishLocalLoadDeps {
  epoch: number;
  isCurrent: () => boolean;
  reload: HwdecReload | null;
  previousFile: string | null;
  loaded: string;
  transitionRef: RefObject<TransitionIntent | null>;
  hwdecReloadRef: RefObject<HwdecReload | null>;
  syncMarginsRef: RefObject<(force?: boolean) => void>;
  setFileReady: (ready: boolean) => void;
}

export interface PlayerFileLoadDeps {
  stream: StreamOpen | null;
  streamRoute: StreamRouteGuard;
  syncMarginsRef: RefObject<(force?: boolean) => void>;
  resumeRef: RefObject<number | undefined>;
  initialWatchRef: RefObject<WatchState | null | undefined>;
  hwdecReloadRef: RefObject<HwdecReload | null>;
  transitionRef: RefObject<TransitionIntent | null>;
  loadEpochRef: RefObject<number>;
  setFinished: (value: boolean) => void;
  setLoadingFile: (value: boolean) => void;
  setFailed: (value: boolean) => void;
  setFileReady: (ready: boolean) => void;
}
