import { usePlayerKeyActions } from "@/hooks/player/keyboard.hook";
import type { usePlayerEnvironment } from "@/hooks/player/environment.hook";
import type { usePlayerInteractions } from "@/hooks/player/interactions.hook";
import type { usePlayerPlayback } from "@/hooks/player/playback.hook";
import type { usePlayerState } from "@/hooks/player/state.hook";
import { playerAtoms, setAutoHide } from "@/store/player.store";

export function usePlayerShortcuts({
  state,
  env,
  playback,
  interactions,
}: {
  state: ReturnType<typeof usePlayerState>;
  env: ReturnType<typeof usePlayerEnvironment>;
  playback: ReturnType<typeof usePlayerPlayback>;
  interactions: ReturnType<typeof usePlayerInteractions>;
}) {
  const { onToggleDiagnostics, onToggleCheatsheet, onTogglePlaylist, onOpenJump } = state;
  const { toggleFullscreen, applyAlwaysOnTop, applyViewMode, exitCinemaMode } = env;
  const {
    onPlayPause,
    onVolume,
    onMute,
    onFrameStep,
    onFileNext,
    onFilePrev,
    onSpeedStep,
    onCycleTrack,
  } = playback;
  const {
    onSeekBy,
    onChapterJump,
    nudgeOffset,
    onResetDelays,
    onSkipShortcut,
    onSeekTo,
    onSeekPercent,
    onPlaylistFocus,
    onPlaylistActivate,
  } = interactions;

  return usePlayerKeyActions({
    onPlayPause,
    onSeekBy,
    onChapterJump,
    onVolume,
    onMute,
    onFrameStep,
    nudgeOffset,
    onResetDelays,
    onToggleAutoHide: () => setAutoHide(!playerAtoms.autoHide.get()),
    onToggleDiagnostics,
    onToggleCheatsheet,
    onToggleFullscreen: toggleFullscreen,
    onToggleAlwaysOnTop: applyAlwaysOnTop,
    onViewMode: applyViewMode,
    onExitCinemaMode: exitCinemaMode,
    onFileNext,
    onFilePrev,
    onTogglePlaylist,
    onSkipShortcut,
    onSpeedStep,
    onCycleTrack,
    onSeekTo,
    onSeekPercent,
    onOpenJump,
    onPlaylistFocus,
    onPlaylistActivate,
  });
}
