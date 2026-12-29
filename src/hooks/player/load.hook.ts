import { useCallback } from "react";

import { usePlayerFileDrop } from "@/hooks/player/file.drop.hook";
import { usePlayerFileLoad } from "@/hooks/player/file.load.hook";
import { useLivePlaylistSync } from "@/hooks/player/live.sync.hook";
import type { usePlayerEnvironment } from "@/hooks/player/environment.hook";
import type { usePlayerPlayback } from "@/hooks/player/playback.hook";
import type { usePlayerState } from "@/hooks/player/state.hook";
import { usePlayerSettingsSync } from "@/hooks/player/settings.sync.hook";
import { useStreamTrackPrefs } from "@/hooks/player/stream.track.prefs.hook";
import { ignore } from "@/lib/core/shared/promise.utils";

export function usePlayerLoadBridge({
  state,
  env,
  playback,
}: {
  state: ReturnType<typeof usePlayerState>;
  env: ReturnType<typeof usePlayerEnvironment>;
  playback: ReturnType<typeof usePlayerPlayback>;
}) {
  const {
    resumeRef,
    initialWatchRef,
    hwdecReloadRef,
    transitionRef,
    loadEpochRef,
    setFinished,
    streamTracksPending,
    tracks,
    hasFile,
  } = state;
  const { stream, syncMarginsRef, setLoadingFile, setFailed, streamNext, liveWatch, retrySession } =
    env;
  const { streamRoute, markFileReady, handleRestoreTracks } = playback;
  const { handleFileLoaded, reloadPlayingFile, retryPlayback } = usePlayerFileLoad({
    stream,
    streamRoute,
    syncMarginsRef,
    resumeRef,
    initialWatchRef,
    hwdecReloadRef,
    transitionRef,
    loadEpochRef,
    setFinished,
    setLoadingFile,
    setFailed,
    setFileReady: markFileReady,
  });
  const handleRetryPlayer = useCallback<() => void>(() => {
    if (streamNext.failed) {
      ignore(streamNext.retry());

      return;
    }

    if (hasFile) retryPlayback();
    else retrySession();
  }, [hasFile, retryPlayback, retrySession, streamNext]);

  useLivePlaylistSync(liveWatch, { onPlayingFileModified: reloadPlayingFile });
  useStreamTrackPrefs(stream, tracks, {
    enabled: streamTracksPending,
    onRestored: handleRestoreTracks,
  });
  usePlayerFileDrop();
  usePlayerSettingsSync();

  return { handleFileLoaded, handleRetryPlayer };
}
