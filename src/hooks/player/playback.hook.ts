import { useCallback } from "react";

import type { usePlayerEnvironment } from "@/hooks/player/environment.hook";
import type { usePlayerState } from "@/hooks/player/state.hook";
import { usePlayerTracks } from "@/hooks/player/tracks.hook";
import { usePlayerTransport } from "@/hooks/player/transport.hook";
import { canControlPlayback } from "@/lib/core/ui/loading.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { setPaused } from "@/lib/player/playback.utils";
import { playerWindowTitle } from "@/lib/player/player.chrome.utils";
import { useScreenshot } from "@/hooks/screenshot.hook";
import { setPlaybackPaused } from "@/store/player.store";
import { useStreamRouteGuard } from "@/hooks/player/stream.route.hook";

export function usePlayerPlayback({
  state,
  env,
}: {
  state: ReturnType<typeof usePlayerState>;
  env: ReturnType<typeof usePlayerEnvironment>;
}) {
  const {
    path,
    parseTitlesPlayer,
    network,
    mediaTitle,
    icyTitle,
    t,
    hasFile,
    fileReady,
    fileReadyRef,
    frameReadyRef,
    setFileReady,
    setStreamTracksPend,
    transitionRef,
    setFinished,
    hwdecReloadRef,
    loadEpochRef,
  } = state;
  const { stream, videoRef, loadingFile, failed, setLoadingFile, setFailed, streamNext } = env;
  const title = playerWindowTitle({
    path,
    stream,
    parseTitlesPlayer,
    network,
    mediaTitle,
    icyTitle,
    t,
  });

  const { capture: screenshot, close: closeScreenshot } = useScreenshot({
    videoElement: () => videoRef.current,
  });

  const controlsReady = canControlPlayback(hasFile, fileReady, loadingFile, failed);
  const markFileReady = useCallback<(ready: boolean) => void>(
    (ready: boolean) => {
      fileReadyRef.current = ready;
      setFileReady(ready);

      if (ready && frameReadyRef.current) setLoadingFile(false);
    },
    [setLoadingFile, frameReadyRef, fileReadyRef, setFileReady],
  );
  const handleRestoreTracks = useCallback<() => void>(() => {
    setStreamTracksPend(false);
    const transition = transitionRef.current;

    transitionRef.current = null;

    if (transition && !transition.paused) {
      setPlaybackPaused(false);
      ignore(setPaused(false).catch(() => setPlaybackPaused(true)));
    }

    markFileReady(true);
  }, [markFileReady, setStreamTracksPend, transitionRef]);
  const streamRoute = useStreamRouteGuard({ session: stream, setLoadingFile, setFailed });
  const { onSelectTrack, onCycleTrack, onAddExternalSubtitle, onAddExternalAudio } =
    usePlayerTracks();
  const {
    onPlay,
    onPause,
    onPlayPause,
    onFileNext,
    onFilePrev,
    onPlayIndex,
    onVolume,
    onMute,
    onSpeed,
    handleHwdec,
    onSpeedStep,
    onFrameStep,
    onCycleSub,
    restart,
    close,
  } = usePlayerTransport({
    setFinished,
    setLoadingFile,
    streamNext,
    streaming: stream !== null,
    onCycleTrack,
    hwdecReloadRef,
    transitionRef,
    loadEpochRef,
  });

  return {
    title,
    screenshot,
    closeScreenshot,
    controlsReady,
    markFileReady,
    handleRestoreTracks,
    streamRoute,
    onSelectTrack,
    onCycleTrack,
    onAddExternalSubtitle,
    onAddExternalAudio,
    onPlay,
    onPause,
    onPlayPause,
    onFileNext,
    onFilePrev,
    onPlayIndex,
    onVolume,
    onMute,
    onSpeed,
    handleHwdec,
    onSpeedStep,
    onFrameStep,
    onCycleSub,
    restart,
    close,
  };
}
