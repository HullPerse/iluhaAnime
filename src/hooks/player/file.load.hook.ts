import type { FinishLocalLoadDeps, PlayerFileLoadDeps } from "@/types/player/file.load";
import { useCallback, useEffect, useRef } from "react";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import {
  applyFileState,
  applyFileTracks,
  playPlaylistIndex,
  readDuration,
  readPath,
  readTracks,
  seekTo,
  setPaused,
  setMpvProperty,
} from "@/lib/player/playback.utils";
import { fileStatePatch, restoreLoadedPause } from "@/lib/player/player.chrome.utils";
import {
  RESUME_END_MARGIN,
  RESUME_MIN,
  needsExactSeek,
  resolveLoadPosition,
  shouldSkipUiSeek,
} from "@/lib/player/resume.utils";
import { loadSidecarTracks } from "@/lib/player/sidecar.utils";
import { isNetworkMedia } from "@/lib/player/stream.url.utils";
import { loadStreamSubtitles } from "@/lib/player/stream.subtitles.utils";
import { measurePlayerStartup, recordControlsReady } from "@/lib/player/startup.utils";
import { prefLangTrackId, resolveTrackId, trackIdentity } from "@/lib/player/track.identity.utils";
import { hydrateMediaEntry } from "@/store/media.store";
import {
  playerAtoms,
  playbackAtoms,
  seedTrackSelection,
  setSeekTarget,
  streamSession,
} from "@/store/player.store";
import type { FilePlaybackState } from "@/types/player/playback";
import type { HwdecReload } from "@/types/player/resume";

function watchDuration(entry: Awaited<ReturnType<typeof hydrateMediaEntry>>): number {
  return entry && entry.duration > 0 ? entry.duration : 0;
}

async function resolveLiveDuration(hint: number, position: number): Promise<number> {
  if (hint > 0) return hint;

  return position > 0 ? await readDuration() : 0;
}

async function seekToSavedPosition(
  position: number,
  reload: HwdecReload | null,
  resume: number | undefined,
  liveDuration: number,
  loaded: string,
): Promise<void> {
  const inside =
    position > RESUME_MIN && (liveDuration <= 0 || position < liveDuration - RESUME_END_MARGIN);

  if (shouldSkipUiSeek(reload, resume, position)) {
    setSeekTarget(position, loaded);

    return;
  }

  if (!needsExactSeek(reload, position, inside)) return;

  setSeekTarget(position, loaded);
  await seekTo(position, "exact", loaded);
}

async function applyRestoredTracks(
  state: FilePlaybackState,
  loaded: string,
  firstSidecar: string | undefined,
  isCurrent: () => boolean,
): Promise<void> {
  const [tracks, readFailure] = await attempt(readTracks());

  if (!isCurrent()) return;

  if (readFailure) {
    reportBackgroundError("player.file-tracks", readFailure);

    return;
  }

  playbackAtoms.tracks.set(tracks);
  const settings = playerAtoms.settings.get();
  const audioTrack =
    resolveTrackId(tracks, "audio", state.audioTrack, state.audioTrackKey) ??
    (state.audioTrackKey ? undefined : prefLangTrackId(tracks, "audio", settings.audioLanguage));
  const subtitleTrack =
    state.subtitleTrack === "no"
      ? "no"
      : (resolveTrackId(tracks, "sub", state.subtitleTrack, state.subtitleTrackKey) ??
        (state.subtitleTrackKey
          ? undefined
          : prefLangTrackId(tracks, "sub", settings.subtitleLanguage)));

  const fallbackSubtitle =
    subtitleTrack === undefined && state.subtitleTrackKey === undefined ? firstSidecar : undefined;

  const condition =
    audioTrack === undefined && subtitleTrack === undefined && fallbackSubtitle === undefined;

  if (condition) {
    return;
  }
  const [, failure] = await attempt(
    applyFileTracks({ audioTrack, subtitleTrack }, loaded, fallbackSubtitle),
  );

  if (!isCurrent()) return;

  if (failure) {
    reportBackgroundError("player.file-tracks", failure);

    return;
  }

  const audio = tracks.find((track) => track.type === "audio" && track.id === audioTrack);
  const subtitle = tracks.find((track) => track.type === "sub" && track.id === subtitleTrack);

  seedTrackSelection({
    audioTrack,
    audioTrackKey: audio ? trackIdentity(audio) || undefined : undefined,
    subtitleTrack,
    subtitleTrackKey: subtitle ? trackIdentity(subtitle) || undefined : undefined,
  });
}

async function finishLocalLoad({
  epoch,
  isCurrent,
  reload,
  previousFile,
  loaded,
  transitionRef,
  hwdecReloadRef,
  syncMarginsRef,
  setFileReady,
}: FinishLocalLoadDeps): Promise<void> {
  if (!isCurrent()) return;
  hwdecReloadRef.current = null;

  await setPaused(true);

  if (!isCurrent()) return;
  const pending = transitionRef.current;

  transitionRef.current = null;
  const transition =
    pending && (pending.epoch === undefined || pending.epoch + 1 === epoch) ? pending : null;

  await restoreLoadedPause({
    reload,
    transition,
    previousFile,
    loaded,
    pauseNextEpisode: playerAtoms.settings.get().pauseNextEpisode,
  });

  if (!isCurrent()) return;
  syncMarginsRef.current(true);
  setFileReady(true);
  recordControlsReady(true);
}

export function usePlayerFileLoad({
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
  setFileReady,
}: PlayerFileLoadDeps) {
  const { previousFileRef, reloadPlayingFile, retryPlayback, finishNetworkLoad } = useLogicPart1({
    loadEpochRef,
    transitionRef,
    hwdecReloadRef,
    setLoadingFile,
    setFailed,
    stream,
    streamRoute,
    resumeRef,
    initialWatchRef,
    syncMarginsRef,
    setFileReady,
  });

  const handleFileLoaded = useCallback<() => Promise<void>>(async () => {
    recordControlsReady(false);
    loadEpochRef.current += 1;
    const epoch = loadEpochRef.current;
    const isCurrent = () => loadEpochRef.current === epoch;
    setFinished(false);
    setFileReady(false);
    setSeekTarget(null);
    const loaded = await readPath();

    if (!isCurrent()) return;

    if (!loaded) {
      setFileReady(true);

      return;
    }

    playbackAtoms.durationHint.set(0);
    seedTrackSelection({});

    if (streamSession.get() !== null) {
      previousFileRef.current = null;
      syncMarginsRef.current(true);
      await loadStreamSubtitles(streamSession.get(), isCurrent);

      return;
    }

    playbackAtoms.streamResume.set(null);
    playbackAtoms.duration.set(0);

    if (isNetworkMedia(loaded)) {
      await finishNetworkLoad(isCurrent);

      return;
    }

    const previousFile = previousFileRef.current;
    previousFileRef.current = loaded;
    const reload = hwdecReloadRef.current;
    const initialWatch = initialWatchRef.current;
    initialWatchRef.current = undefined;
    const entry = await measurePlayerStartup(
      "watch-state",
      () => hydrateMediaEntry(loaded, initialWatch),
      isCurrent,
    );

    if (!isCurrent()) return;
    const hintedDuration = watchDuration(entry);
    playbackAtoms.durationHint.set(hintedDuration);
    const state = fileStatePatch(entry, playbackAtoms.speed.get() || 1);
    await setPaused(true);
    const [, audioFailure] = await attempt(
      setMpvProperty("audio-device", playerAtoms.settings.get().audioDevice),
    );

    if (audioFailure) reportBackgroundError("player.audio-device", audioFailure);

    if (!isCurrent()) return;
    const [, timingFailure] = await attempt(
      measurePlayerStartup(
        "file-state",
        () => applyFileState({ ...state, audioTrack: undefined, subtitleTrack: undefined }, loaded),
        isCurrent,
      ),
    );

    if (timingFailure) reportBackgroundError("player.file-state", timingFailure);

    if (!isCurrent()) return;

    const resume = resumeRef.current;
    resumeRef.current = undefined;
    const position = resolveLoadPosition(reload, resume, entry?.position);
    const liveDuration = await resolveLiveDuration(hintedDuration, position);

    if (!isCurrent()) return;
    await seekToSavedPosition(position, reload, resume, liveDuration, loaded);

    if (!isCurrent()) return;

    const firstSidecar = await measurePlayerStartup(
      "sidecars",
      () => loadSidecarTracks(loaded, isCurrent),
      isCurrent,
    );

    if (!isCurrent()) return;
    await measurePlayerStartup(
      "tracks",
      () => applyRestoredTracks(state, loaded, firstSidecar, isCurrent),
      isCurrent,
    );

    await finishLocalLoad({
      epoch,
      isCurrent,
      reload,
      previousFile,
      loaded,
      transitionRef,
      hwdecReloadRef,
      syncMarginsRef,
      setFileReady,
    });
  }, [
    finishNetworkLoad,
    hwdecReloadRef,
    initialWatchRef,
    loadEpochRef,
    resumeRef,
    setFileReady,
    setFinished,
    syncMarginsRef,
    transitionRef,
    previousFileRef,
  ]);

  return { handleFileLoaded, reloadPlayingFile, retryPlayback };
}

function useLogicPart1({
  loadEpochRef,
  transitionRef,
  hwdecReloadRef,
  setLoadingFile,
  setFailed,
  stream,
  streamRoute,
  resumeRef,
  initialWatchRef,
  syncMarginsRef,
  setFileReady,
}: {
  loadEpochRef: React.RefObject<number>;
  transitionRef: React.RefObject<import("@/types/player/transition").TransitionIntent | null>;
  hwdecReloadRef: React.RefObject<import("@/types/player/resume").HwdecReload | null>;
  setLoadingFile: (value: boolean) => void;
  setFailed: (value: boolean) => void;
  stream: import("@/types/player/video.player").StreamOpen | null;
  streamRoute: import("@/types/player/stream.route").StreamRouteGuard;
  resumeRef: React.RefObject<number | undefined>;
  initialWatchRef: React.RefObject<
    import("@/types/player/video.player").WatchState | null | undefined
  >;
  syncMarginsRef: React.RefObject<(force?: boolean) => void>;
  setFileReady: (ready: boolean) => void;
}) {
  const previousFileRef = useRef<string | null>(null);
  useEffect(
    () => () => {
      loadEpochRef.current += 1;
      transitionRef.current = null;
    },
    [loadEpochRef, transitionRef],
  );
  const reloadPlayingFile = useCallback<() => void>(() => {
    const playlistIndex = playbackAtoms.playlistIndex.get();

    if (!playbackAtoms.hasFile.get() || playlistIndex < 0) return;
    hwdecReloadRef.current = {
      position: playbackAtoms.timePos.get(),
      paused: playbackAtoms.paused.get(),
    };
    setLoadingFile(true);
    ignore(setPaused(true));
    playPlaylistIndex(playlistIndex).catch((error: unknown) => {
      hwdecReloadRef.current = null;
      setLoadingFile(false);
      reportBackgroundError("player.reload", error);
    });
  }, [hwdecReloadRef, setLoadingFile]);

  const retryPlayback = useCallback<() => void>(() => {
    setFailed(false);

    if (stream !== null) {
      streamRoute.retryNow();

      return;
    }

    reloadPlayingFile();
  }, [reloadPlayingFile, setFailed, stream, streamRoute]);

  const finishNetworkLoad = useCallback<(isCurrent: () => boolean) => Promise<void>>(
    async (isCurrent: () => boolean) => {
      previousFileRef.current = null;
      const paused = transitionRef.current?.paused ?? hwdecReloadRef.current?.paused ?? false;
      transitionRef.current = null;
      hwdecReloadRef.current = null;
      resumeRef.current = undefined;
      initialWatchRef.current = undefined;
      await setMpvProperty("speed", 1);

      if (!isCurrent()) return;
      await setPaused(paused);

      if (!isCurrent()) return;
      syncMarginsRef.current(true);
      setFileReady(true);
      recordControlsReady(true);
    },
    [transitionRef, hwdecReloadRef, resumeRef, initialWatchRef, syncMarginsRef, setFileReady],
  );

  return { previousFileRef, reloadPlayingFile, retryPlayback, finishNetworkLoad };
}
