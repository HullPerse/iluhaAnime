import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

import ContextMenu from "@/components/shared/contextMenu.component";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import ScreenshotModal from "@/components/shared/screenshot/modal.screenshot";
import { VOLUME_STEP } from "@/config/player/video.config";
import { useI18n } from "@/hooks/i18n.hook";
import { usePlayerFileDrop } from "@/hooks/player/fileDrop.hook";
import { usePlayerEvents } from "@/hooks/player/events.hook";
import { usePlayerKeyboardActions } from "@/hooks/player/keyboard.hook";
import { usePlayerOverlayState } from "@/hooks/player/overlayState.hook";
import { usePlayerPlaylistFocus } from "@/hooks/player/playlistFocus.hook";
import { usePlayerTransport } from "@/hooks/player/transport.hook";
import { useLivePlaylistSync } from "@/hooks/player/liveSync.hook";
import { usePlayerFileLoad } from "@/hooks/player/fileLoad.hook";
import { usePlayerModernMenu } from "@/hooks/player/modernMenu.hook";
import { usePlayerScreen } from "@/hooks/player/screen.hook";
import { useSeekHandlers } from "@/hooks/player/seek.hook";
import { usePlayerStream, useStreamNext } from "@/hooks/player/stream.hook";
import { useDropAlert } from "@/hooks/player/chromeState.hook";
import { usePlayerViewChrome } from "@/hooks/player/viewChrome.hook";
import { usePlayerMargins } from "@/hooks/player/margins.hook";
import { usePlayerLoupe } from "@/hooks/player/loupe.hook";
import { usePlayerOffsets } from "@/hooks/player/offsets.hook";
import { usePlayerSession } from "@/hooks/player/session.hook";
import { useSectionDetection } from "@/hooks/player/sectionDetection.hook";
import { usePlayerSettingsSync } from "@/hooks/player/settingsSync.hook";
import { useStreamRouteGuard } from "@/hooks/player/streamRoute.hook";
import { useStreamTrackPrefs } from "@/hooks/player/streamTrackPrefs.hook";
import { usePlayerTracks } from "@/hooks/player/tracks.hook";
import { usePlayerWatchProgress } from "@/hooks/player/watchProgress.hook";
import { useScreenshot } from "@/hooks/screenshot.hook";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import { startsOnPlayerControl } from "@/lib/player/playerDrag.utils";
import {
  LOADING_TIMEOUT_MS,
  canControlPlayback,
  shouldShowEmptyPlayer,
  shouldShowLoadingSpinner,
} from "@/lib/core/ui/loading.utils";
import {
  loadQueue,
  movePlaylistIndex,
  removePlaylistIndex,
  setPaused,
} from "@/lib/player/playback.utils";
import {
  barClass,
  hideDefaultTracks,
  modernMenuEnabled,
  navigationAvailability,
  playerWindowTitle,
  rootClass,
  shouldHideCursor,
  videoSectionClass,
  videoSurfaceClass,
} from "@/lib/player/playerChrome.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { ignore } from "@/lib/core/shared/promise.utils";
import {
  patchPlayerSettings,
  playbackAtoms,
  playerAtoms,
  resetPlayback,
  setAutoHide,
  setEofMode,
  setPlaybackPaused,
  setProfile,
  setSeekMode,
  streamSession,
  settleSeek,
} from "@/store/player.store";
import { settingsAtoms } from "@/store/settings.store";
import type { HwdecReload } from "@/types/player/resume";
import type { TransitionIntent } from "@/types/player/transition";
import type { MpvTrack, PlayerSettings, WatchState } from "@/types/player/videoPlayer";

import { PlayerRuntime } from "@/routes/components/player/runtime.player";
import PlayerBezel from "@/routes/components/player/bezel.player";
import BufferingOverlay from "@/routes/components/player/media/buffering.player";
import DiagnosticsOverlay from "@/routes/components/player/media/diagnostics.player";
import EmptyPlayer from "@/routes/components/player/media/empty.player";
import PlayerHeader from "@/routes/components/player/media/header.player";
import JumpToTime from "@/routes/components/player/media/jump.player";
import Keyboard from "@/routes/components/player/media/keyboard.player";
import OsdOverlay from "@/routes/components/player/media/offset.player";
import SkipButton from "@/routes/components/player/media/skip.player";
import PlayerStatus from "@/routes/components/player/media/status.player";
import PlayerBottomBar from "@/routes/components/player/modern/bottom.modern";
import { PlayerFadeOverlay } from "@/routes/components/player/media/fade.player";
import { PlayerPanel } from "@/routes/components/player/media/panel.player";
import PlayerSidePanel from "@/routes/components/player/side.player";

const STREAM_TRACK_RESTORE_TIMEOUT_MS = 3000;

function selectedInternalAudioIndex(tracks: MpvTrack[]): number | undefined {
  const index = tracks
    .filter((track) => track.type === "audio" && !track.external)
    .findIndex((track) => track.selected);

  return index !== -1 ? index : undefined;
}

function PlayerComponent() {
  const { t } = useI18n();

  const path = useCell(playbackAtoms.path);
  const network = useCell(playbackAtoms.network);
  const mediaTitle = useCell(playbackAtoms.mediaTitle);
  const icyTitle = useCell(playbackAtoms.icyTitle);
  const parseTitlesPlayer = useCell(settingsAtoms.parseTitlesPlayer);
  const hasFile = useCell(playbackAtoms.hasFile);
  const liveDuration = useCell(playbackAtoms.duration);
  const durationHint = useCell(playbackAtoms.durationHint);
  const duration = liveDuration > 0 ? liveDuration : durationHint;
  const paused = useCell(playbackAtoms.paused);
  const muted = useCell(playbackAtoms.muted);
  const speed = useCell(playbackAtoms.speed);
  const eofReached = useCell(playbackAtoms.eofReached);
  const playlistIndex = useCell(playbackAtoms.playlistIndex);
  const playlistCount = useCell(playbackAtoms.playlistCount);
  const tracks = useCell(playbackAtoms.tracks);
  const chapters = useCell(playbackAtoms.chapters);
  const seekTarget = useCell(playbackAtoms.seekTarget);
  const streamResume = useCell(playbackAtoms.streamResume);
  const pausedForCache = useCell(playbackAtoms.pausedForCache);
  const ready = useCell(playbackAtoms.ready);

  const eofMode = useCell(playerAtoms.eofMode);
  const hwdec = useCell(playerAtoms.hwdec);
  const seekMode = useCell(playerAtoms.seekMode);
  const volume = useCell(playerAtoms.volume);
  const autoHide = useCell(playerAtoms.autoHide);
  const alwaysOnTop = useCell(playerAtoms.alwaysOnTop);
  const profile = useCell(playerAtoms.profile);
  const settings = useCell(playerAtoms.settings);
  const playerType = useCell(settingsAtoms.playerType);
  const playerContextMenu = useCell(settingsAtoms.playerContextMenu);
  const showModernMenu = modernMenuEnabled(playerType, playerContextMenu);

  const {
    panel,
    setPanel,
    jumpOpen,
    setJumpOpen,
    diagnosticsOpen,
    playlistOpen,
    setPlaylistOpen,
    menuOpen,
    setMenuOpen,
    playlistFocus,
    setPlaylistFocus,
    closeOverlay,
    onToggleDiagnostics,
    onToggleCheatsheet,
    onTogglePlaylist,
    onOpenJump,
  } = usePlayerOverlayState();
  const [finished, setFinished] = useState<boolean>(false);
  const [hasShownFrame, setHasShownFrame] = useState<boolean>(false);
  const [streamTracksPending, setStreamTracksPending] = useState<boolean>(false);

  const resumeRef = useRef<number | undefined>(undefined);
  const initialWatchRef = useRef<WatchState | null | undefined>(undefined);
  const hwdecReloadRef = useRef<HwdecReload | null>(null);
  const transitionRef = useRef<TransitionIntent | null>(null);
  const loadEpochRef = useRef<number>(0);
  const frameReadyRef = useRef<boolean>(false);
  const fileReadyRef = useRef<boolean>(false);
  const [fileReady, setFileReady] = useState<boolean>(false);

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
    selectedAudio: selectedInternalAudioIndex(tracks),
  });
  const { failed, setFailed, loadingFile, setLoadingFile, liveWatch, setLiveWatch, retrySession } =
    usePlayerSession({ videoRef, syncMarginsRef, resumeRef, initialWatchRef });
  const onEpisodeLoading = useCallback(() => {
    setFailed(false);
    setLoadingFile(true);
  }, [setFailed, setLoadingFile]);
  const onEpisodeFailure = useCallback(() => {
    ignore(setPaused(true));
    setLoadingFile(false);
    setFailed(true);
  }, [setFailed, setLoadingFile]);
  const streamNext = useStreamNext({
    onLoading: onEpisodeLoading,
    onFailure: onEpisodeFailure,
    transitionRef,
  });
  const playerStream = usePlayerStream();
  const { hasNext, hasPrev } = navigationAvailability({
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
  const markFileReady = useCallback(
    (ready: boolean) => {
      fileReadyRef.current = ready;
      setFileReady(ready);

      if (ready && frameReadyRef.current) setLoadingFile(false);
    },
    [setLoadingFile]
  );
  const restoreStreamTracks = useCallback(() => {
    setStreamTracksPending(false);
    const transition = transitionRef.current;

    transitionRef.current = null;

    if (transition && !transition.paused) {
      setPlaybackPaused(false);
      ignore(setPaused(false).catch(() => setPlaybackPaused(true)));
    }

    markFileReady(true);
  }, [markFileReady]);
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
  const retryPlayer = useCallback(() => {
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
    onRestored: restoreStreamTracks,
  });
  usePlayerFileDrop();
  usePlayerSettingsSync();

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
      setStreamTracksPending(false);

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
          }
        )
      );
    },
    onFileLoaded: () => {
      frameReadyRef.current = false;
      markFileReady(false);
      setStreamTracksPending(streamSession.get() !== null);
      ignore(
        handleFileLoaded().catch((error: unknown) => {
          transitionRef.current = null;
          reportBackgroundError("player.file-load", error);
          setLoadingFile(false);
          setFailed(true);
        })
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

      if (
        reason === "eof" &&
        belongsToStream &&
        activeStream !== null &&
        eofMode === "next" &&
        streamNext.hasNext
      ) {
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

  useEffect(() => {
    if (!loadingFile) return;
    const task = scheduleTask("timeout", LOADING_TIMEOUT_MS, () => {
      if (fileReadyRef.current) setLoadingFile(false);
    });

    return () => task.cancel();
  }, [loadingFile, setLoadingFile]);

  useEffect(() => {
    if (!streamTracksPending) return;
    const task = scheduleTask("timeout", STREAM_TRACK_RESTORE_TIMEOUT_MS, restoreStreamTracks);

    return () => task.cancel();
  }, [restoreStreamTracks, streamTracksPending]);

  usePlayerWatchProgress({ playlistOpen });

  const onVideoClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (consumeVideoDrag()) return;

      if (!settings.pauseOnVideoClick || event.button !== 0 || startsOnPlayerControl(event.target))
        return;

      if (!playbackAtoms.hasFile.get()) return;

      if (!fileReady || loadingFile || failed) return;
      onPlayPause();
    },
    [consumeVideoDrag, failed, fileReady, loadingFile, onPlayPause, settings.pauseOnVideoClick]
  );

  const {
    onScrub,
    onCommitSeek,
    onSeekTo,
    onSeekChapter,
    onMediaJump,
    onSeekBy,
    onSkipChapter,
    onSeekPercent,
    onSkipShortcut,
    onChapterJump,
  } = useSeekHandlers({ hasPrev, hasNext, onFilePrev, onFileNext });

  const handlePatchSettings = useCallback((patch: Partial<PlayerSettings>) => {
    patchPlayerSettings(patch);
  }, []);

  const { nudgeOffset, onResetDelays } = usePlayerOffsets();

  const { onPlaylistFocus, onPlaylistActivate } = usePlayerPlaylistFocus({
    playlistOpen,
    playlistFocus,
    setPlaylistFocus,
    onPlayIndex,
  });

  const onKeyboardAction = usePlayerKeyboardActions({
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

  const eofPaused = eofReached && (eofMode === "pause" || eofMode === "none");

  const cabinet = usePlayerScreen(ready, settings, hasFile);
  const loupeBlocked = [
    !controlsReady,
    !hasShownFrame,
    panel,
    menuOpen,
    jumpOpen,
    diagnosticsOpen,
    finished,
  ].some(Boolean);
  usePlayerLoupe(videoRef, !loupeBlocked, settings.loupeMode);

  const videoWrap = (node: ReactNode): ReactNode =>
    showModernMenu ? (
      <ContextMenu entries={modernEntries} open={menuOpen} onOpenChange={setMenuOpen}>
        {node}
      </ContextMenu>
    ) : (
      node
    );

  return (
    <div className={rootClass({ hasFile, failed, cursorHidden })}>
      <Keyboard
        onAction={(action) => {
          if (
            controlsReady ||
            [
              "toggleFullscreen",
              "toggleAlwaysOnTop",
              "viewMinimal",
              "viewCompact",
              "viewNormal",
              "exitCinemaMode",
              "toggleCheatsheet",
              "toggleDiagnostics",
              "togglePlaylist",
              "toggleAutoHide",
            ].includes(action)
          ) {
            onKeyboardAction(action);
          }
        }}
        onWheel={(direction) => {
          if (controlsReady) onVolume(playerAtoms.volume.get() + direction * VOLUME_STEP);
        }}
        onFullscreenKey={onFullscreenKey}
      />
      <PlayerRuntime stream={stream} loadingFile={loadingFile} hasNext={streamNext.hasNext} />

      {chrome.showHeader && (
        <div className={barClass({ position: "top", immersive, hidden: barsHidden })}>
          <PlayerHeader
            title={title}
            cinema={cinema}
            fullscreen={fullscreen}
            onOpenSettings={() => setPanel("settings")}
            onToggleCinema={toggleCinema}
            onToggleFullscreen={() => ignore(toggleFullscreen())}
            onClose={close}
          />
        </div>
      )}

      <div className={videoSectionClass(immersive)}>
        <div className="flex h-full min-h-0 flex-row gap-1">
          {videoWrap(
            <div
              ref={videoRef}
              data-player-video=""
              data-player-ready={fileReady ? "true" : "false"}
              className={videoSurfaceClass(tracks, fileReady)}
              onClick={onVideoClick}
              onMouseDown={onVideoMouseDown}
              onMouseMove={onVideoMouseMove}
              onMouseUp={onVideoMouseUp}
              onContextMenu={(event) => {
                event.preventDefault();

                if (showModernMenu) setMenuOpen(true);
              }}
            >
              <PlayerFadeOverlay hasNext={hasNext} />

              {cabinet !== null && <PlayerBezel variant={cabinet} />}

              <OsdOverlay alwaysOnTop={alwaysOnTop} />
              <BufferingOverlay
                visible={hasFile && !failed && !loadingFile && pausedForCache === true}
              />
              {diagnosticsOpen && <DiagnosticsOverlay />}

              {dropAlert && (
                <div className="windows95-border windows95-font bg-primary/95 absolute top-4 left-4 z-(--z-sticky) p-2 text-left text-sm">
                  <span className="font-bold">
                    {t("player.media.watchdog.dropped", {
                      drops: dropAlert.drops,
                      percent: Math.round(dropAlert.ratio * 100),
                    })}
                  </span>
                </div>
              )}

              {shouldShowEmptyPlayer(hasFile, loadingFile, failed, hasShownFrame) && (
                <EmptyPlayer />
              )}

              {shouldShowLoadingSpinner(hasFile, loadingFile, failed, hasShownFrame) && (
                <div className="windows95-border bg-primary pointer-events-none absolute top-2 left-2 z-(--z-sticky) p-1">
                  <SmallLoader size={4} />
                </div>
              )}

              {controlsReady && (
                <SkipButton
                  duration={duration}
                  chapters={chapters}
                  hasNext={hasNext}
                  raised={immersive}
                  onSkip={onSkipChapter}
                  onFileNext={onFileNext}
                />
              )}

              {jumpOpen && <JumpToTime onCommit={onSeekTo} onClose={() => setJumpOpen(false)} />}

              <PlayerStatus
                visible={hasFile}
                finished={finished}
                eofPaused={eofPaused}
                failed={failed}
                loading={loadingFile}
                hasNext={hasNext}
                streaming={stream !== null}
                onRestart={restart}
                onRetry={retryPlayer}
                onNext={onFileNext}
                onClose={close}
              />
            </div>
          )}

          {playlistOpen && (
            <PlayerSidePanel
              onMove={(from, to) => movePlaylistIndex(from, to)}
              onPlay={onPlayIndex}
              onRemove={(index) => removePlaylistIndex(index)}
              focusedIndex={playlistFocus}
            />
          )}
        </div>
      </div>

      <div className={barClass({ position: "bottom", immersive, hidden: barsHidden })}>
        <fieldset
          className="contents"
          disabled={!controlsReady}
          inert={!controlsReady}
          data-player-controls
          aria-busy={!controlsReady}
        >
          <PlayerBottomBar
            variant={chrome.bottom}
            playerType={playerType}
            hasFile={hasFile}
            paused={paused}
            duration={duration}
            chapters={chapters}
            tracks={tracks}
            hasPrev={hasPrev}
            hasNext={hasNext}
            immersive={immersive}
            autoHide={autoHide}
            speed={speed}
            volume={volume}
            muted={muted}
            playlistOpen={playlistOpen}
            seekTarget={seekTarget ?? streamResume}
            onPlay={onPlay}
            onPlayIndex={onPlayIndex}
            onPause={onPause}
            onPlayPause={onPlayPause}
            onSeekTo={onSeekTo}
            onScrub={onScrub}
            onCommitSeek={onCommitSeek}
            onMediaJump={onMediaJump}
            onFileNext={onFileNext}
            onFrameStep={onFrameStep}
            onCycleSub={onCycleSub}
            onSpeed={onSpeed}
            onVolume={onVolume}
            onMute={onMute}
            onToggleAutoHide={() => setAutoHide(!autoHide)}
            onTogglePlaylist={() => setPlaylistOpen((previous) => !previous)}
            hideTracks={hideDefaultTracks(playerType, playerContextMenu)}
            onSelectAudio={onSelectTrack("audio")}
            onSelectSub={onSelectTrack("sub")}
            onAddAudio={() => ignore(onAddExternalAudio())}
            onAddSubtitle={() => ignore(onAddExternalSubtitle())}
            stream={playerStream}
          />
        </fieldset>
      </div>

      <PlayerPanel
        panel={panel}
        settings={settings}
        hwdec={hwdec}
        seekMode={seekMode}
        eofMode={eofMode}
        autoHide={autoHide}
        profile={profile}
        streaming={stream !== null}
        onClose={() => setPanel(null)}
        onPatchSettings={handlePatchSettings}
        onHwdec={handleHwdec}
        onSeekMode={setSeekMode}
        onEofMode={setEofMode}
        onAutoHide={setAutoHide}
        onProfile={setProfile}
      />

      {screenshot && <ScreenshotModal capture={screenshot} onClose={closeScreenshot} />}
    </div>
  );
}

export default PlayerComponent;
