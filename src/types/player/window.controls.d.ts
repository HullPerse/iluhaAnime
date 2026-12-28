import type { PlayerViewMode } from "@/types/player/video.player";

export interface WindowControlDeps {
  fullscreen: boolean;
  viewMode: PlayerViewMode;
  cinema: boolean;
  setFullscreen: (value: boolean) => void;
  setViewMode: (mode: PlayerViewMode) => void;
  setCinema: (value: boolean) => void;
  closeOverlay: () => boolean;
}
