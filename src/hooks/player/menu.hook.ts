import type { usePlayerEnvironment } from "@/hooks/player/environment.hook";
import type { usePlayerInteractions } from "@/hooks/player/interactions.hook";
import { usePlayerModernMenu } from "@/hooks/player/modern.menu.hook";
import type { usePlayerPlayback } from "@/hooks/player/playback.hook";
import type { usePlayerState } from "@/hooks/player/state.hook";
import { setEofMode } from "@/store/player.store";

export function usePlayerMenu({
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
  const {
    showModernMenu,
    paused,
    tracks,
    chapters,
    playlistOpen,
    alwaysOnTop,
    speed,
    eofMode,
    settings,
    setPanel,
    setPlaylistOpen,
  } = state;
  const { fullscreen, viewMode, playerStream, toggleFullscreen, applyViewMode, applyAlwaysOnTop } =
    env;
  const { controlsReady, onPlayPause, onFilePrev, onFileNext, onSelectTrack, onSpeed } = playback;
  const { onSeekChapter, handlePatchSettings } = interactions;
  const {
    session: playerStreamSession,
    variants: playerStreamVariants,
    variantsLoading: playerStreamLoading,
    variantsFailed: playerStreamFailed,
    switching: playerStreamSwitching,
    switchVariant: switchStreamVariant,
    switchQuality: switchStreamQuality,
    reloadVariants: reloadStreamVariants,
  } = playerStream;

  const modernEntries = usePlayerModernMenu({
    enabled: showModernMenu,
    hasFile: controlsReady,
    paused,
    tracks,
    chapters,
    playlistOpen,
    fullscreen,
    viewMode,
    alwaysOnTop,
    speed,
    eofMode,
    playerMode: settings.playerMode,
    cabinet: settings.cabinet,
    streamSession: playerStreamSession,
    streamVariants: playerStreamVariants,
    streamVariantsLoading: playerStreamLoading,
    streamVariantsFailed: playerStreamFailed,
    streamSwitching: playerStreamSwitching || !controlsReady,
    onPlayPause,
    onPrevFile: onFilePrev,
    onNextFile: onFileNext,
    onSelectTrack,
    onSeekTo: onSeekChapter,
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
  });

  return { modernEntries };
}
