import type { DroppedFramesData, PlayerOpenRequest } from "@/types/player/video.player";

export interface PlayerEventHandlers {
  onOpenRequest?: (request: PlayerOpenRequest) => void;
  onFileLoaded?: () => void;
  onEndFile?: (reason: string, path?: string) => void;
  onPlaybackRestart?: (path: string) => void;
  onIdle?: () => void;
  onShutdown?: () => void;
  onError?: () => void;
  onDroppedFrames?: (data: DroppedFramesData) => void;
}
