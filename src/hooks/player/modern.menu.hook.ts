import type { PlayerModernMenuDeps } from "@/types/player/modern.menu";
import { useMemo } from "react";
import { useDerived } from "@hullperse/hp_utils/react";
import { playbackIsLive } from "@/store/player.store";
import { ignore } from "@/lib/core/shared/promise.utils";
import { startFrameStep } from "@/lib/player/playback.utils";
import { buildModernPlayerMenu } from "@/routes/components/player/modern/menu.modern";
import type { ContextMenuEntry } from "@/types/ui/context.menu";

export function usePlayerModernMenu({
  enabled,
  hasFile,
  paused,
  tracks,
  chapters,
  playlistOpen,
  fullscreen,
  viewMode,
  alwaysOnTop,
  speed,
  eofMode,
  playerMode,
  cabinet,
  streamSession,
  streamVariants,
  streamVariantsLoading,
  streamVariantsFailed,
  streamSwitching,
  onPlayPause,
  onPrevFile,
  onNextFile,
  onSelectTrack,
  onSeekTo,
  onSpeed,
  setEofMode,
  toggleFullscreen,
  applyViewMode,
  applyAlwaysOnTop,
  setPanel,
  setPlaylistOpen,
  handlePatchSettings,
  switchStreamVariant,
  switchStreamQuality,
  reloadStreamVariants,
}: PlayerModernMenuDeps): ContextMenuEntry[] {
  const live = useDerived(playbackIsLive);

  return useMemo<ContextMenuEntry[]>(() => {
    if (!enabled) return [];

    return buildModernPlayerMenu(
      {
        hasFile,
        live,
        paused,
        tracks,
        chapters,
        playlistOpen,
        fullscreen,
        viewMode,
        alwaysOnTop,
        speed,
        eofMode,
        playerMode,
        cabinet,
        stream:
          streamSession === null
            ? null
            : {
                session: streamSession,
                variants: streamVariants,
                variantsLoading: streamVariantsLoading,
                variantsFailed: streamVariantsFailed,
                switching: streamSwitching,
              },
      },
      {
        onPlayPause,
        onFrameStep: (forward) => ignore(startFrameStep(forward)),
        onPrevFile,
        onNextFile,
        onSelectAudio: onSelectTrack("audio"),
        onSelectSub: onSelectTrack("sub"),
        onSeekTo,
        onSpeed,
        onTogglePlaylist: () => setPlaylistOpen((previous) => !previous),
        onToggleFullscreen: () => ignore(toggleFullscreen()),
        onViewMode: applyViewMode,
        onToggleAlwaysOnTop: () => applyAlwaysOnTop(!alwaysOnTop),
        onEofMode: setEofMode,
        onPlayerMode: (mode) => handlePatchSettings({ playerMode: mode }),
        onCabinet: (value) => handlePatchSettings({ cabinet: value }),
        onOpenSettings: () => setPanel("settings"),
        onOpenCheatsheet: () => setPanel("cheatsheet"),
        onSelectVariant: (variant) => ignore(switchStreamVariant(variant)),
        onSelectQuality: (label) => ignore(switchStreamQuality(label)),
        onRetryVariants: reloadStreamVariants,
      },
    );
  }, [
    live,
    enabled,
    hasFile,
    paused,
    tracks,
    chapters,
    playlistOpen,
    fullscreen,
    viewMode,
    alwaysOnTop,
    speed,
    eofMode,
    playerMode,
    cabinet,
    streamSession,
    streamVariants,
    streamVariantsLoading,
    streamVariantsFailed,
    streamSwitching,
    onPlayPause,
    onPrevFile,
    onNextFile,
    onSelectTrack,
    onSeekTo,
    onSpeed,
    setEofMode,
    toggleFullscreen,
    applyViewMode,
    applyAlwaysOnTop,
    setPanel,
    setPlaylistOpen,
    handlePatchSettings,
    switchStreamVariant,
    switchStreamQuality,
    reloadStreamVariants,
  ]);
}
