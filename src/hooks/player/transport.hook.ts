import { useCallback } from "react";

import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import { stepSpeed } from "@/lib/core/player/speed.utils";
import { translate } from "@/lib/locale/i18n.utils";
import {
  closePlayerWindow,
  nextFile,
  playPlaylistIndex,
  previousFile,
  seekTo,
  setMpvProperty,
  setPaused,
  setSpeed,
  startFrameStep,
} from "@/lib/player/playback.utils";
import { addNotification } from "@/store/notification.store";
import {
  playbackAtoms,
  playbackIsLive,
  setHwdec,
  setPlaybackMuted,
  setPlaybackPaused,
  setPlaybackSpeed,
  setSeekTarget,
  setVolume,
} from "@/store/player.store";
import type { PlayerTransport, PlayerTransportOpts } from "@/types/player/transport";

export function usePlayerTransport(options: PlayerTransportOpts): PlayerTransport {
  const {
    setFinished,
    setLoadingFile,
    streamNext,
    streaming,
    onCycleTrack,
    hwdecReloadRef,
    transitionRef,
    loadEpochRef,
  } = options;

  const handlePlay = useCallback<() => void>(() => {
    if (!playbackAtoms.hasFile.get()) return;

    if (playbackIsLive.get() && playbackAtoms.paused.get()) {
      if (transitionRef.current) {
        transitionRef.current.paused = false;

        return;
      }

      const index = playbackAtoms.playlistIndex.get();

      if (index < 0) return;
      const transition = { paused: false, epoch: loadEpochRef.current };
      transitionRef.current = transition;
      setFinished(false);
      setLoadingFile(true);
      ignore(
        playPlaylistIndex(index).catch((error: unknown) => {
          if (transitionRef.current !== transition) return;
          transitionRef.current = null;
          setLoadingFile(false);
          reportBackgroundError("player.live-resume", error);
        }),
      );

      return;
    }

    if (transitionRef.current) transitionRef.current.paused = false;

    if (playbackAtoms.eofReached.get() && !playbackIsLive.get()) {
      setFinished(false);
      setSeekTarget(0);
      setPlaybackPaused(false);
      seekTo(0, "exact")
        .then(() => setPaused(false))
        .catch(() => {
          setPlaybackPaused(true);
        });

      return;
    }

    setPlaybackPaused(false);
    setPaused(false).catch(() => setPlaybackPaused(true));
  }, [setFinished, setLoadingFile, transitionRef, loadEpochRef]);

  const handlePause = useCallback<() => void>(() => {
    if (transitionRef.current) transitionRef.current.paused = true;
    setPlaybackPaused(true);
    setPaused(true).catch(() => setPlaybackPaused(false));
  }, [transitionRef]);

  const handlePlayPause = useCallback<() => void>(() => {
    if (playbackAtoms.paused.get()) {
      handlePlay();

      return;
    }

    handlePause();
  }, [handlePause, handlePlay]);

  const handleFileNext = useCallback<() => void>(() => {
    const transition = {
      paused: transitionRef.current?.paused ?? playbackAtoms.paused.get(),
      epoch: loadEpochRef.current,
    };
    transitionRef.current = transition;
    setFinished(false);
    setLoadingFile(true);

    if (streaming) {
      ignore(streamNext.goNext("manual"));

      return;
    }

    setPlaybackPaused(true);
    ignore(
      setPaused(true)
        .then(nextFile)
        .catch((error: unknown) => {
          if (transitionRef.current !== transition) return;
          transitionRef.current = null;
          setLoadingFile(false);
          setPlaybackPaused(transition.paused);
          ignore(setPaused(transition.paused));
          reportBackgroundError("player.next", error);
        }),
    );
  }, [setFinished, setLoadingFile, streamNext, streaming, transitionRef, loadEpochRef]);

  const {
    handleFilePrev,
    handlePlayIndex,
    handleVolume,
    handleMute,
    handleSpeed,
    handleHwdec,
    handleSpeedStep,
  } = useLogicPart1({ transitionRef, loadEpochRef, setFinished, setLoadingFile, hwdecReloadRef });

  const handleFrameStep = useCallback<(forward: boolean) => void>((forward: boolean) => {
    const condition =
      playbackIsLive.get() || !playbackAtoms.tracks.get().some((track) => track.type === "video");

    if (condition) {
      return;
    }
    ignore(startFrameStep(forward));
  }, []);

  const handleCycleSub = useCallback<() => void>(() => {
    onCycleTrack("sub");
  }, [onCycleTrack]);

  const close = useCallback<() => void>(() => {
    ignore(closePlayerWindow());
  }, []);

  const restart = useCallback<() => void>(() => {
    setFinished(false);

    if (playbackIsLive.get()) {
      ignore(playPlaylistIndex(playbackAtoms.playlistIndex.get()));

      return;
    }

    ignore(seekTo(0, "exact").then(() => setPaused(false)));
  }, [setFinished]);

  return {
    onPlay: handlePlay,
    onPause: handlePause,
    onPlayPause: handlePlayPause,
    onFileNext: handleFileNext,
    onFilePrev: handleFilePrev,
    onPlayIndex: handlePlayIndex,
    onVolume: handleVolume,
    onMute: handleMute,
    onSpeed: handleSpeed,
    handleHwdec,
    onSpeedStep: handleSpeedStep,
    onFrameStep: handleFrameStep,
    onCycleSub: handleCycleSub,
    restart,
    close,
  };
}

function useLogicPart1({
  transitionRef,
  loadEpochRef,
  setFinished,
  setLoadingFile,
  hwdecReloadRef,
}: {
  transitionRef: { current: import("@/types/player/transition").TransitionIntent | null };
  loadEpochRef: { current: number };
  setFinished: (value: boolean) => void;
  setLoadingFile: (value: boolean) => void;
  hwdecReloadRef: { current: import("@/types/player/resume").HwdecReload | null };
}) {
  const handleFilePrev = useCallback<() => void>(() => {
    const transition = {
      paused: transitionRef.current?.paused ?? playbackAtoms.paused.get(),
      epoch: loadEpochRef.current,
    };
    transitionRef.current = transition;
    setFinished(false);
    setLoadingFile(true);
    setPlaybackPaused(true);
    ignore(
      setPaused(true)
        .then(previousFile)
        .catch((error: unknown) => {
          if (transitionRef.current !== transition) return;
          transitionRef.current = null;
          setLoadingFile(false);
          setPlaybackPaused(transition.paused);
          ignore(setPaused(transition.paused));
          reportBackgroundError("player.previous", error);
        }),
    );
  }, [setFinished, setLoadingFile, transitionRef, loadEpochRef]);

  const handlePlayIndex = useCallback<(index: number) => Promise<void>>(
    async (index: number) => {
      const transition = {
        paused: transitionRef.current?.paused ?? playbackAtoms.paused.get(),
        epoch: loadEpochRef.current,
      };
      transitionRef.current = transition;
      setLoadingFile(true);
      setPlaybackPaused(true);
      await setPaused(true)
        .then(() => playPlaylistIndex(index))
        .catch((error: unknown) => {
          if (transitionRef.current === transition) {
            transitionRef.current = null;
            setLoadingFile(false);
            setPlaybackPaused(transition.paused);
            ignore(setPaused(transition.paused));
          }

          throw error;
        });
    },
    [setLoadingFile, transitionRef, loadEpochRef],
  );

  const handleVolume = useCallback<(value: number) => void>((value: number) => {
    const clamped = Math.min(1, Math.max(0, value));
    setVolume(clamped);

    if (playbackAtoms.muted.get()) {
      setPlaybackMuted(false);
      setMpvProperty("mute", false).catch(() => setPlaybackMuted(true));
    }
  }, []);

  const handleMute = useCallback<() => void>(() => {
    const next = !playbackAtoms.muted.get();
    setPlaybackMuted(next);
    setMpvProperty("mute", next).catch(() => setPlaybackMuted(!next));
  }, []);

  const handleSpeed = useCallback<(value: number) => void>((value: number) => {
    if (playbackIsLive.get()) return;
    const previous = playbackAtoms.speed.get();
    setPlaybackSpeed(value);
    setSpeed(value).catch(() => setPlaybackSpeed(previous));
  }, []);

  const handleHwdec = useCallback<(mode: Parameters<PlayerTransport["handleHwdec"]>[0]) => void>(
    (mode: Parameters<PlayerTransport["handleHwdec"]>[0]) => {
      const playlistIndex = playbackAtoms.playlistIndex.get();
      const timePos = playbackAtoms.timePos.get();
      const paused = playbackAtoms.paused.get();
      setHwdec(mode);

      if (!playbackAtoms.hasFile.get() || playlistIndex < 0) return;
      hwdecReloadRef.current = { position: timePos, paused };
      setLoadingFile(true);
      setPlaybackPaused(true);
      ignore(setPaused(true));
      setMpvProperty("hwdec", mode)
        .then(() => playPlaylistIndex(playlistIndex))
        .catch((error: unknown) => {
          hwdecReloadRef.current = null;
          setLoadingFile(false);
          reportBackgroundError("player.hwdec.reload", error);
          addNotification(translate("player.media.error.title"), "error", String(error));
        });
    },
    [hwdecReloadRef, setLoadingFile],
  );

  const handleSpeedStep = useCallback<(direction: number) => void>(
    (direction: number) => {
      handleSpeed(stepSpeed(playbackAtoms.speed.get(), direction));
    },
    [handleSpeed],
  );

  return {
    handleFilePrev,
    handlePlayIndex,
    handleVolume,
    handleMute,
    handleSpeed,
    handleHwdec,
    handleSpeedStep,
  };
}
