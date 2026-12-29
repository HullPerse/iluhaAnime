import { useCallback } from "react";

import { useDropAlert } from "@/hooks/player/chrome.state.hook";
import { usePlayerMargins } from "@/hooks/player/margins.hook";
import type { usePlayerState } from "@/hooks/player/state.hook";
import { usePlayerSession } from "@/hooks/player/session.hook";
import { useSectionDetection } from "@/hooks/player/section.detection.hook";
import { usePlayerStream, useStreamNext } from "@/hooks/player/stream.hook";
import { usePlayerViewChrome } from "@/hooks/player/view.chrome.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import { setPaused } from "@/lib/player/playback.utils";
import { navAvail, shouldHideCursor } from "@/lib/player/player.chrome.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { streamSession } from "@/store/player.store";
import type { MpvTrack } from "@/types/player/video.player";

function selectedAudioIndex(tracks: MpvTrack[]): number | undefined {
  const index = tracks
    .filter((track) => track.type === "audio" && !track.external)
    .findIndex((track) => track.selected);

  return index !== -1 ? index : undefined;
}

export function usePlayerEnvironment({ state }: { state: ReturnType<typeof usePlayerState> }) {
  const {
    autoHide,
    menuOpen,
    closeOverlay,
    path,
    playlistIndex,
    playlistCount,
    network,
    settings,
    tracks,
    resumeRef,
    initialWatchRef,
    transitionRef,
    panel,
    jumpOpen,
    diagnosticsOpen,
    playlistOpen,
  } = state;
  const {
    cinema,
    viewMode,
    fullscreen,
    chrome,
    immersive,
    barsHidden,
    toggleFullscreen,
    applyViewMode,
    toggleCinema,
    applyAlwaysOnTop,
    exitCinemaMode,
    onFullscreenKey,
    onVideoMouseDown,
    onVideoMouseMove,
    onVideoMouseUp,
    consumeVideoDrag,
  } = usePlayerViewChrome({ autoHide, menuOpen, closeOverlay });
  const { videoRef, syncMargins, syncMarginsRef } = usePlayerMargins(immersive);
  const stream = useCell(streamSession);
  useSectionDetection({
    path,
    playlistIndex,
    playlistCount,
    network,
    streaming: stream !== null,
    mode: settings.sectionDetection,
    selectedAudio: selectedAudioIndex(tracks),
  });
  const { failed, setFailed, loadingFile, setLoadingFile, liveWatch, setLiveWatch, retrySession } =
    usePlayerSession({ videoRef, syncMarginsRef, resumeRef, initialWatchRef });
  const handleEpisodeLoading = useCallback<() => void>(() => {
    setFailed(false);
    setLoadingFile(true);
  }, [setFailed, setLoadingFile]);
  const handleEpisodeFailure = useCallback<() => void>(() => {
    ignore(setPaused(true));
    setLoadingFile(false);
    setFailed(true);
  }, [setFailed, setLoadingFile]);
  const streamNext = useStreamNext({
    onLoading: handleEpisodeLoading,
    onFailure: handleEpisodeFailure,
    transitionRef,
  });
  const playerStream = usePlayerStream();
  const { hasNext, hasPrev } = navAvail({
    stream: stream !== null,
    hasNextEpisode: streamNext.hasNext,
    playlistCount,
    playlistIndex,
  });
  const { dropAlert, showDropAlert } = useDropAlert();
  const cursorHidden = shouldHideCursor({
    barsHidden,
    panelOpen: panel !== null,
    jumpOpen,
    diagnosticsOpen,
    playlistOpen,
    menuOpen,
    dropAlert,
  });

  return {
    cinema,
    viewMode,
    fullscreen,
    chrome,
    immersive,
    barsHidden,
    toggleFullscreen,
    applyViewMode,
    toggleCinema,
    applyAlwaysOnTop,
    exitCinemaMode,
    onFullscreenKey,
    onVideoMouseDown,
    onVideoMouseMove,
    onVideoMouseUp,
    consumeVideoDrag,
    videoRef,
    syncMargins,
    syncMarginsRef,
    stream,
    failed,
    setFailed,
    loadingFile,
    setLoadingFile,
    liveWatch,
    setLiveWatch,
    retrySession,
    streamNext,
    playerStream,
    hasNext,
    hasPrev,
    dropAlert,
    showDropAlert,
    cursorHidden,
  };
}
