import { usePlayerEvents } from "@/hooks/player/events.hook";
import type { usePlayerEnvironment } from "@/hooks/player/environment.hook";
import type { usePlayerLoadBridge } from "@/hooks/player/load.hook";
import type { usePlayerPlayback } from "@/hooks/player/playback.hook";
import type { usePlayerState } from "@/hooks/player/state.hook";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import { loadQueue } from "@/lib/player/playback.utils";
import { resetPlayback, settleSeek, streamSession } from "@/store/player.store";

export function usePlayerEventBridge({
  state,
  env,
  playback,
  load,
}: {
  state: ReturnType<typeof usePlayerState>;
  env: ReturnType<typeof usePlayerEnvironment>;
  playback: ReturnType<typeof usePlayerPlayback>;
  load: ReturnType<typeof usePlayerLoadBridge>;
}) {
  const {
    transitionRef,
    loadEpochRef,
    frameReadyRef,
    setFinished,
    initialWatchRef,
    resumeRef,
    setStreamTracksPend,
    setHasShownFrame,
    fileReadyRef,
    eofMode,
  } = state;
  const { setLoadingFile, setFailed, streamNext, setLiveWatch, syncMargins, showDropAlert } = env;
  const { streamRoute, markFileReady } = playback;
  const { handleFileLoaded } = load;

  usePlayerEvents({
    onOpenRequest: (request) => {
      if (request.files.length === 0) return;
      transitionRef.current = null;
      loadEpochRef.current += 1;
      frameReadyRef.current = false;
      markFileReady(false);
      setFinished(false);
      setFailed(false);
      setLoadingFile(true);
      initialWatchRef.current = request.initialWatch;
      setStreamTracksPend(false);

      if (request.stream) {
        streamSession.set(request.stream);

        return;
      }

      streamSession.set(null);
      resumeRef.current = request.resume;
      setLiveWatch(request.watch ?? null);
      ignore(
        loadQueue(request.files, request.resume, request.startIndex, request.requestId).catch(
          (error: unknown) => {
            setLoadingFile(false);
            setFailed(true);

            return error;
          },
        ),
      );
    },
    onFileLoaded: () => {
      frameReadyRef.current = false;
      markFileReady(false);
      setStreamTracksPend(streamSession.get() !== null);
      ignore(
        handleFileLoaded().catch((error: unknown) => {
          transitionRef.current = null;
          reportBackgroundError("player.file-load", error);
          setLoadingFile(false);
          setFailed(true);
        }),
      );
    },
    onEndFile: (reason, eventPath) => {
      setFinished(false);

      if (reason === "error") {
        streamRoute.failNow();

        return;
      }

      const activeStream = streamSession.get();
      const belongsToStream = eventPath === undefined || eventPath === activeStream?.mediaUrl;

      const condition =
        reason === "eof" &&
        belongsToStream &&
        activeStream !== null &&
        eofMode === "next" &&
        streamNext.hasNext;

      if (condition) {
        setLoadingFile(true);
        ignore(streamNext.goNext("eof"));
      }
    },
    onIdle: () => {
      setFinished(true);
    },
    onPlaybackRestart: (path) => {
      settleSeek(path);
      streamRoute.markPlaying();
      frameReadyRef.current = true;
      setHasShownFrame(true);

      if (fileReadyRef.current) setLoadingFile(false);
      syncMargins(true);
    },
    onShutdown: () => {
      resetPlayback();
    },
    onError: () => {
      streamRoute.failNow();
    },
    onDroppedFrames: (data) => {
      showDropAlert(data);
    },
  });
}
