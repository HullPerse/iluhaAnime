import type { ChapterJumpDirection } from "@/types/core/chapter";
import type { PlayerViewMode } from "@/types/player/video.player";

export interface KeyboardActions {
  onPlayPause: () => void;
  onSeekBy: (seconds: number) => void;
  onChapterJump: (direction: ChapterJumpDirection) => void;
  onVolume: (value: number) => void;
  onMute: () => void;
  onFrameStep: (forward: boolean) => void;
  nudgeOffset: (kind: "sub" | "audio", direction: number, fine: boolean) => void;
  onResetDelays: () => void;
  onToggleAutoHide: () => void;
  onToggleDiagnostics: () => void;
  onToggleCheatsheet: () => void;
  onToggleFullscreen: () => void;
  onToggleAlwaysOnTop: (value: boolean) => void;
  onViewMode: (mode: PlayerViewMode) => void;
  onExitCinemaMode: () => void;
  onFileNext: () => void;
  onFilePrev: () => void;
  onTogglePlaylist: () => void;
  onSkipShortcut: () => void;
  onSpeedStep: (direction: number) => void;
  onCycleTrack: (kind: "audio" | "sub") => void;
  onSeekTo: (time: number) => void;
  onSeekPercent: (percent: number) => void;
  onOpenJump: () => void;
  onPlaylistFocus: (delta: number) => void;
  onPlaylistActivate: () => void;
}
