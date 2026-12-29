import type { PlayerBottomBarProps } from "@/types/core/bottom.modern";
import type { MpvTrack } from "@/types/player/video.player";

export interface ModernControlsOptions {
  tracks: MpvTrack[];
  duration: number;
  onMediaJump: PlayerBottomBarProps["onMediaJump"];
  onSeekTo: (seconds: number) => void;
  onFrameStep: (forward: boolean) => void;
}
