import type { HwdecReload } from "@/types/player/resume";
import type { TransitionIntent } from "@/types/player/transition";
import type { DroppedFramesData } from "@/types/player/video.player";

export interface LoadedPauseState {
  reload: HwdecReload | null;
  transition: TransitionIntent | null;
  previousFile: string | null;
  loaded: string;
  pauseNextEpisode: boolean;
}

export interface CursorHiddenState {
  barsHidden: boolean;
  panelOpen: boolean;
  jumpOpen: boolean;
  diagnosticsOpen: boolean;
  playlistOpen: boolean;
  menuOpen: boolean;
  dropAlert: DroppedFramesData | null;
}
