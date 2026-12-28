import type { KeybindAction } from "@/types/ui/keybinds";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

import ContextMenu from "@/components/shared/context.menu.component";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import ScreenshotModal from "@/components/shared/screenshot/modal.screenshot";
import { VOLUME_STEP } from "@/config/player/video.config";
import { useI18n } from "@/hooks/i18n.hook";
import { usePlayerFileDrop } from "@/hooks/player/file.drop.hook";
import { usePlayerEvents } from "@/hooks/player/events.hook";
import { usePlayerKeyActions } from "@/hooks/player/keyboard.hook";
import { usePlayerOverlayState } from "@/hooks/player/overlay.state.hook";
import { usePlaylistFocus } from "@/hooks/player/playlist.focus.hook";
import { usePlayerTransport } from "@/hooks/player/transport.hook";
import { useLivePlaylistSync } from "@/hooks/player/live.sync.hook";
import { usePlayerFileLoad } from "@/hooks/player/file.load.hook";
import { usePlayerModernMenu } from "@/hooks/player/modern.menu.hook";
import { usePlayerScreen } from "@/hooks/player/screen.hook";
import { useSeekHandlers } from "@/hooks/player/seek.hook";
import { usePlayerStream, useStreamNext } from "@/hooks/player/stream.hook";
import { useDropAlert } from "@/hooks/player/chrome.state.hook";
import { usePlayerViewChrome } from "@/hooks/player/view.chrome.hook";
import { usePlayerMargins } from "@/hooks/player/margins.hook";
import { usePlayerLoupe } from "@/hooks/player/loupe.hook";
import { usePlayerOffsets } from "@/hooks/player/offsets.hook";
import { usePlayerSession } from "@/hooks/player/session.hook";
import { useSectionDetection } from "@/hooks/player/section.detection.hook";
import { usePlayerSettingsSync } from "@/hooks/player/settings.sync.hook";
import { useStreamRouteGuard } from "@/hooks/player/stream.route.hook";
import { useStreamTrackPrefs } from "@/hooks/player/stream.track.prefs.hook";
import { usePlayerTracks } from "@/hooks/player/tracks.hook";
import { usePlayerWatchProg } from "@/hooks/player/watch.progress.hook";
import { useScreenshot } from "@/hooks/screenshot.hook";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import { startsOnPlayerControl } from "@/lib/player/player.drag.utils";
import {
  LOADING_TIMEOUT_MS,
  canControlPlayback,
  shouldShowEmptyPlayer,
  shouldShowLoadSpinner,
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
  navAvail,
  playerWindowTitle,
  rootClass,
  shouldHideCursor,
  videoSectionClass,
  videoSurfaceClass,
} from "@/lib/player/player.chrome.utils";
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
import type { MpvTrack, PlayerSettings, WatchState } from "@/types/player/video.player";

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

const TRACK_RESTORE_MS = 3000;

function selIntAudioIndex(tracks: MpvTrack[]): number | undefined {
  const index = tracks
    .filter((track) => track.type === "audio" && !track.external)
    .findIndex((track) => track.selected);

  return index !== -1 ? index : undefined;
}

const handleMove: (from: number, to: number) => Promise<void> = (from, to) =>
  movePlaylistIndex(from, to);
const handleRemove: (index: number) => Promise<void> = (index) => removePlaylistIndex(index);

function PlayerComponent() {
  const {
    t,
    hasFile,
    duration,
    paused,
    muted,
    speed,
    eofReached,
    tracks,
    chapters,
    seekTarget,
    streamResume,
    pausedForCache,
    ready,
    eofMode,
    hwdec,
    seekMode,
    volume,
    autoHide,
    alwaysOnTop,
    profile,
    settings,
    playerType,
    playerContextMenu,
    showModernMenu,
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
    onToggleDiagnostics,
    onToggleCheatsheet,
    onTogglePlaylist,
    onOpenJump,
    finished,
    setFinished,
    hasShownFrame,
    setHasShownFrame,
    streamTracksPending,
    setStreamTracksPend,
    resumeRef,
    initialWatchRef,
    transitionRef,
    loadEpochRef,
    frameReadyRef,
    fileReadyRef,
    fileReady,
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
    stream,
    failed,
    setFailed,
    loadingFile,
    setLoadingFile,
    setLiveWatch,
    streamNext,
    playerStream,
    hasNext,
    hasPrev,
    dropAlert,
    showDropAlert,
    cursorHidden,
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
    handleFileLoaded,
    handleRetryPlayer,
  } = useLogicPart8();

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

  const {
    handleVideoClick,
    onScrub,
    onCommitSeek,
    onSeekTo,
    onMediaJump,
    onSkipChapter,
    handlePatchSettings,
    eofPaused,
    cabinet,
    videoWrap,
    handleAction,
    handleWheel,
    handleSetPanel,
    handleIgnore,
    handleContextMenu,
    handleSetJumpOpen,
    handleSetAutoHide,
    handleSetPlaylistOpen,
    handleAddAudio,
    handleAddSubtitle,
    handleClose,
  } = useLogicPart6({
    loadingFile,
    fileReadyRef,
    setLoadingFile,
    streamTracksPending,
    handleRestoreTracks,
    playlistOpen,
    consumeVideoDrag,
    settings,
    fileReady,
    failed,
    onPlayPause,
    hasPrev,
    hasNext,
    onFilePrev,
    onFileNext,
    playlistFocus,
    setPlaylistFocus,
    onPlayIndex,
    onVolume,
    onMute,
    onFrameStep,
    onToggleDiagnostics,
    onToggleCheatsheet,
    toggleFullscreen,
    applyAlwaysOnTop,
    applyViewMode,
    exitCinemaMode,
    onTogglePlaylist,
    onSpeedStep,
    onCycleTrack,
    onOpenJump,
    playerStream,
    showModernMenu,
    controlsReady,
    paused,
    tracks,
    chapters,
    fullscreen,
    viewMode,
    alwaysOnTop,
    speed,
    eofMode,
    onSelectTrack,
    onSpeed,
    setPanel,
    setPlaylistOpen,
    eofReached,
    ready,
    hasFile,
    hasShownFrame,
    panel,
    menuOpen,
    jumpOpen,
    diagnosticsOpen,
    finished,
    videoRef,
    setMenuOpen,
    setJumpOpen,
    autoHide,
    onAddExternalAudio,
    onAddExternalSubtitle,
  });

  return (
    <div className={rootClass({ hasFile, failed, cursorHidden })}>
      <renderParts.part1
        handleAction={handleAction}
        handleWheel={handleWheel}
        onFullscreenKey={onFullscreenKey}
        stream={stream}
        loadingFile={loadingFile}
        streamNext={streamNext}
        chrome={chrome}
        immersive={immersive}
        barsHidden={barsHidden}
        title={title}
        cinema={cinema}
        fullscreen={fullscreen}
        handleSetPanel={handleSetPanel}
        toggleCinema={toggleCinema}
        handleIgnore={handleIgnore}
        close={close}
        videoWrap={videoWrap}
        videoRef={videoRef}
        fileReady={fileReady}
        tracks={tracks}
        handleVideoClick={handleVideoClick}
        onVideoMouseDown={onVideoMouseDown}
        onVideoMouseMove={onVideoMouseMove}
        onVideoMouseUp={onVideoMouseUp}
        handleContextMenu={handleContextMenu}
        hasNext={hasNext}
        cabinet={cabinet}
        alwaysOnTop={alwaysOnTop}
        hasFile={hasFile}
        failed={failed}
        pausedForCache={pausedForCache}
        diagnosticsOpen={diagnosticsOpen}
        dropAlert={dropAlert}
        t={t}
        hasShownFrame={hasShownFrame}
        controlsReady={controlsReady}
        duration={duration}
        chapters={chapters}
        onSkipChapter={onSkipChapter}
        onFileNext={onFileNext}
        jumpOpen={jumpOpen}
        onSeekTo={onSeekTo}
        handleSetJumpOpen={handleSetJumpOpen}
        finished={finished}
        eofPaused={eofPaused}
        restart={restart}
        handleRetryPlayer={handleRetryPlayer}
        playlistOpen={playlistOpen}
        onPlayIndex={onPlayIndex}
        playlistFocus={playlistFocus}
      />

      <renderParts.part2
        immersive={immersive}
        barsHidden={barsHidden}
        controlsReady={controlsReady}
        chrome={chrome}
        playerType={playerType}
        hasFile={hasFile}
        paused={paused}
        duration={duration}
        chapters={chapters}
        tracks={tracks}
        hasPrev={hasPrev}
        hasNext={hasNext}
        autoHide={autoHide}
        speed={speed}
        volume={volume}
        muted={muted}
        playlistOpen={playlistOpen}
        seekTarget={seekTarget}
        streamResume={streamResume}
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
        handleSetAutoHide={handleSetAutoHide}
        handleSetPlaylistOpen={handleSetPlaylistOpen}
        playerContextMenu={playerContextMenu}
        onSelectTrack={onSelectTrack}
        handleAddAudio={handleAddAudio}
        handleAddSubtitle={handleAddSubtitle}
        playerStream={playerStream}
        panel={panel}
        settings={settings}
        hwdec={hwdec}
        seekMode={seekMode}
        eofMode={eofMode}
        profile={profile}
        stream={stream}
        handleClose={handleClose}
        handlePatchSettings={handlePatchSettings}
        handleHwdec={handleHwdec}
        screenshot={screenshot}
        closeScreenshot={closeScreenshot}
      />
    </div>
  );
}

export default PlayerComponent;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  handleAction,
  handleWheel,
  onFullscreenKey,
  stream,
  loadingFile,
  streamNext,
  chrome,
  immersive,
  barsHidden,
  title,
  cinema,
  fullscreen,
  handleSetPanel,
  toggleCinema,
  handleIgnore,
  close,
  videoWrap,
  videoRef,
  fileReady,
  tracks,
  handleVideoClick,
  onVideoMouseDown,
  onVideoMouseMove,
  onVideoMouseUp,
  handleContextMenu,
  hasNext,
  cabinet,
  alwaysOnTop,
  hasFile,
  failed,
  pausedForCache,
  diagnosticsOpen,
  dropAlert,
  t,
  hasShownFrame,
  controlsReady,
  duration,
  chapters,
  onSkipChapter,
  onFileNext,
  jumpOpen,
  onSeekTo,
  handleSetJumpOpen,
  finished,
  eofPaused,
  restart,
  handleRetryPlayer,
  playlistOpen,
  onPlayIndex,
  playlistFocus,
}: {
  handleAction: (action: import("@/types/ui/keybinds").KeybindAction) => void;
  handleWheel: (direction: number) => void;
  onFullscreenKey: () => void;
  stream: import("@/types/player/video.player").StreamOpen | null;
  loadingFile: boolean;
  streamNext: import("@/types/player/player.stream").PlayerStreamNext;
  chrome: import("@/types/core/view").ViewChrome;
  immersive: boolean;
  barsHidden: boolean;
  title: string;
  cinema: boolean;
  fullscreen: boolean;
  handleSetPanel: () => void;
  toggleCinema: () => void;
  handleIgnore: () => void;
  close: () => void;
  videoWrap: (node: React.ReactNode) => React.ReactNode;
  videoRef: React.RefObject<HTMLDivElement | null>;
  fileReady: boolean;
  tracks: import("@/types/player/video.player").MpvTrack[];
  handleVideoClick: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
  onVideoMouseDown: (event: ReactMouseEvent<HTMLElement>) => void;
  onVideoMouseMove: (event: ReactMouseEvent<HTMLElement>) => void;
  onVideoMouseUp: () => void;
  handleContextMenu: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
  hasNext: boolean;
  cabinet: import("@/types/player/video.player").PlayerBezelVariant | null;
  alwaysOnTop: boolean;
  hasFile: boolean;
  failed: boolean;
  pausedForCache: boolean | undefined;
  diagnosticsOpen: boolean;
  dropAlert: import("@/types/player/video.player").DroppedFramesData | null;
  t: ReturnType<typeof useI18n>["t"];
  hasShownFrame: boolean;
  controlsReady: boolean;
  duration: number;
  chapters: import("@/types/player/video.player").MpvChapter[];
  onSkipChapter: (time: number, nextEpisode: boolean) => void;
  onFileNext: () => void;
  jumpOpen: boolean;
  onSeekTo: (time: number) => void;
  handleSetJumpOpen: () => void;
  finished: boolean;
  eofPaused: boolean;
  restart: () => void;
  handleRetryPlayer: () => void;
  playlistOpen: boolean;
  onPlayIndex: (index: number) => Promise<void>;
  playlistFocus: number | null;
}) {
  return (
    <>
      <Keyboard onAction={handleAction} onWheel={handleWheel} onFullscreenKey={onFullscreenKey} />
      <PlayerRuntime stream={stream} loadingFile={loadingFile} hasNext={streamNext.hasNext} />

      {chrome.showHeader && (
        <div className={barClass({ position: "top", immersive, hidden: barsHidden })}>
          <PlayerHeader
            title={title}
            cinema={cinema}
            fullscreen={fullscreen}
            onOpenSettings={handleSetPanel}
            onToggleCinema={toggleCinema}
            onToggleFullscreen={handleIgnore}
            onClose={close}
          />
        </div>
      )}

      <div className={videoSectionClass(immersive)}>
        <div className="flex h-full min-h-0 flex-row gap-1">
          {videoWrap(
            <div
              ref={videoRef}
              role="presentation"
              data-player-video=""
              data-player-ready={fileReady ? "true" : "false"}
              className={videoSurfaceClass(tracks, fileReady)}
              onClick={handleVideoClick}
              onMouseDown={onVideoMouseDown}
              onMouseMove={onVideoMouseMove}
              onMouseUp={onVideoMouseUp}
              onContextMenu={handleContextMenu}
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

              {shouldShowLoadSpinner(hasFile, loadingFile, failed, hasShownFrame) && (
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

              {jumpOpen && <JumpToTime onCommit={onSeekTo} onClose={handleSetJumpOpen} />}

              <PlayerStatus
                visible={hasFile}
                finished={finished}
                eofPaused={eofPaused}
                failed={failed}
                loading={loadingFile}
                hasNext={hasNext}
                streaming={stream !== null}
                onRestart={restart}
                onRetry={handleRetryPlayer}
                onNext={onFileNext}
                onClose={close}
              />
            </div>,
          )}

          {playlistOpen && (
            <PlayerSidePanel
              onMove={handleMove}
              onPlay={onPlayIndex}
              onRemove={handleRemove}
              focusedIndex={playlistFocus}
            />
          )}
        </div>
      </div>
    </>
  );
}

function renderPart2({
  immersive,
  barsHidden,
  controlsReady,
  chrome,
  playerType,
  hasFile,
  paused,
  duration,
  chapters,
  tracks,
  hasPrev,
  hasNext,
  autoHide,
  speed,
  volume,
  muted,
  playlistOpen,
  seekTarget,
  streamResume,
  onPlay,
  onPlayIndex,
  onPause,
  onPlayPause,
  onSeekTo,
  onScrub,
  onCommitSeek,
  onMediaJump,
  onFileNext,
  onFrameStep,
  onCycleSub,
  onSpeed,
  onVolume,
  onMute,
  handleSetAutoHide,
  handleSetPlaylistOpen,
  playerContextMenu,
  onSelectTrack,
  handleAddAudio,
  handleAddSubtitle,
  playerStream,
  panel,
  settings,
  hwdec,
  seekMode,
  eofMode,
  profile,
  stream,
  handleClose,
  handlePatchSettings,
  handleHwdec,
  screenshot,
  closeScreenshot,
}: {
  immersive: boolean;
  barsHidden: boolean;
  controlsReady: boolean;
  chrome: import("@/types/core/view").ViewChrome;
  playerType: "default" | "modern";
  hasFile: boolean;
  paused: boolean;
  duration: number;
  chapters: import("@/types/player/video.player").MpvChapter[];
  tracks: import("@/types/player/video.player").MpvTrack[];
  hasPrev: boolean;
  hasNext: boolean;
  autoHide: boolean;
  speed: number;
  volume: number;
  muted: boolean;
  playlistOpen: boolean;
  seekTarget: number | null;
  streamResume: number | null;
  onPlay: () => void;
  onPlayIndex: (index: number) => Promise<void>;
  onPause: () => void;
  onPlayPause: () => void;
  onSeekTo: (time: number) => void;
  onScrub: (time: number) => void;
  onCommitSeek: (time: number) => void;
  onMediaJump: (
    direction: import("@/types/core/chapter").ChapterJumpDirection,
    forceFile: boolean,
  ) => "first" | "last" | undefined;
  onFileNext: () => void;
  onFrameStep: (forward: boolean) => void;
  onCycleSub: () => void;
  onSpeed: (value: number) => void;
  onVolume: (value: number) => void;
  onMute: () => void;
  handleSetAutoHide: () => void;
  handleSetPlaylistOpen: () => void;
  playerContextMenu: boolean;
  onSelectTrack: (kind: "audio" | "sub") => (id: number | "no") => Promise<void>;
  handleAddAudio: () => void;
  handleAddSubtitle: () => void;
  playerStream: import("@/types/player/player.stream").PlayerStream;
  panel: import("@/types/player/overlay.state").PlayerPanel;
  settings: import("@/types/player/video.player").PlayerSettings;
  hwdec: import("@/types/player/video.player").HwdecMode;
  seekMode: import("@/types/player/video.player").SeekMode;
  eofMode: import("@/types/player/video.player").EndOfFileMode;
  profile: import("@/types/player/video.player").PlayerProfileId;
  stream: import("@/types/player/video.player").StreamOpen | null;
  handleClose: () => void;
  handlePatchSettings: (
    patch: Partial<import("@/types/player/video.player").PlayerSettings>,
  ) => void;
  handleHwdec: (mode: import("@/types/player/video.player").HwdecMode) => void;
  screenshot: import("@/types/core/screenshot").ScreenshotCapture | null;
  closeScreenshot: () => void;
}) {
  return (
    <>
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
            onToggleAutoHide={handleSetAutoHide}
            onTogglePlaylist={handleSetPlaylistOpen}
            hideTracks={hideDefaultTracks(playerType, playerContextMenu)}
            onSelectAudio={onSelectTrack("audio")}
            onSelectSub={onSelectTrack("sub")}
            onAddAudio={handleAddAudio}
            onAddSubtitle={handleAddSubtitle}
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
        onClose={handleClose}
        onPatchSettings={handlePatchSettings}
        onHwdec={handleHwdec}
        onSeekMode={setSeekMode}
        onEofMode={setEofMode}
        onAutoHide={setAutoHide}
        onProfile={setProfile}
      />

      {screenshot && <ScreenshotModal capture={screenshot} onClose={closeScreenshot} />}
    </>
  );
}

function useLogicPart1() {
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
  const [streamTracksPending, setStreamTracksPend] = useState<boolean>(false);

  const resumeRef = useRef<number | undefined>(undefined);
  const initialWatchRef = useRef<WatchState | null | undefined>(undefined);
  const hwdecReloadRef = useRef<HwdecReload | null>(null);
  const transitionRef = useRef<TransitionIntent | null>(null);
  const loadEpochRef = useRef<number>(0);
  const frameReadyRef = useRef<boolean>(false);
  const fileReadyRef = useRef<boolean>(false);
  const [fileReady, setFileReady] = useState<boolean>(false);

  return {
    t,
    path,
    network,
    mediaTitle,
    icyTitle,
    parseTitlesPlayer,
    hasFile,
    duration,
    paused,
    muted,
    speed,
    eofReached,
    playlistIndex,
    playlistCount,
    tracks,
    chapters,
    seekTarget,
    streamResume,
    pausedForCache,
    ready,
    eofMode,
    hwdec,
    seekMode,
    volume,
    autoHide,
    alwaysOnTop,
    profile,
    settings,
    playerType,
    playerContextMenu,
    showModernMenu,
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
    finished,
    setFinished,
    hasShownFrame,
    setHasShownFrame,
    streamTracksPending,
    setStreamTracksPend,
    resumeRef,
    initialWatchRef,
    hwdecReloadRef,
    transitionRef,
    loadEpochRef,
    frameReadyRef,
    fileReadyRef,
    fileReady,
    setFileReady,
  };
}

function useLogicPart2({
  path,
  stream,
  parseTitlesPlayer,
  network,
  mediaTitle,
  icyTitle,
  t,
  videoRef,
  hasFile,
  fileReady,
  loadingFile,
  failed,
  fileReadyRef,
  setFileReady,
  frameReadyRef,
  setLoadingFile,
  setStreamTracksPend,
  transitionRef,
  setFailed,
  setFinished,
  streamNext,
  hwdecReloadRef,
  loadEpochRef,
}: {
  path: string;
  stream: import("@/types/player/video.player").StreamOpen | null;
  parseTitlesPlayer: boolean;
  network: boolean | undefined;
  mediaTitle: string | undefined;
  icyTitle: string | undefined;
  t: ReturnType<typeof useI18n>["t"];
  videoRef: React.RefObject<HTMLDivElement | null>;
  hasFile: boolean;
  fileReady: boolean;
  loadingFile: boolean;
  failed: boolean;
  fileReadyRef: React.RefObject<boolean>;
  setFileReady: React.Dispatch<React.SetStateAction<boolean>>;
  frameReadyRef: React.RefObject<boolean>;
  setLoadingFile: React.Dispatch<React.SetStateAction<boolean>>;
  setStreamTracksPend: React.Dispatch<React.SetStateAction<boolean>>;
  transitionRef: React.RefObject<import("@/types/player/transition").TransitionIntent | null>;
  setFailed: React.Dispatch<React.SetStateAction<boolean>>;
  setFinished: React.Dispatch<React.SetStateAction<boolean>>;
  streamNext: import("@/types/player/player.stream").PlayerStreamNext;
  hwdecReloadRef: React.RefObject<import("@/types/player/resume").HwdecReload | null>;
  loadEpochRef: React.RefObject<number>;
}) {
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

function useLogicPart3({
  controlsReady,
  onKeyboardAction,
  onVolume,
  setPanel,
  toggleFullscreen,
  showModernMenu,
  setMenuOpen,
  setJumpOpen,
  autoHide,
  setPlaylistOpen,
  onAddExternalAudio,
  onAddExternalSubtitle,
}: {
  controlsReady: boolean;
  onKeyboardAction: (action: import("@/types/ui/keybinds").KeybindAction) => void;
  onVolume: (value: number) => void;
  setPanel: React.Dispatch<
    React.SetStateAction<import("@/types/player/overlay.state").PlayerPanel>
  >;
  toggleFullscreen: () => Promise<void>;
  showModernMenu: boolean;
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setJumpOpen: React.Dispatch<React.SetStateAction<boolean>>;
  autoHide: boolean;
  setPlaylistOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onAddExternalAudio: () => Promise<void>;
  onAddExternalSubtitle: () => Promise<void>;
}) {
  const handleAction = useCallback<(action: KeybindAction) => void>(
    (action) => {
      const condition3 =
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
        ].includes(action);

      if (condition3) {
        onKeyboardAction(action);
      }
    },
    [controlsReady, onKeyboardAction],
  );
  const handleWheel = useCallback<(direction: number) => void>(
    (direction) => {
      if (controlsReady) onVolume(playerAtoms.volume.get() + direction * VOLUME_STEP);
    },
    [controlsReady, onVolume],
  );
  const handleSetPanel = useCallback<() => void>(() => setPanel("settings"), [setPanel]);
  const handleIgnore = useCallback<() => void>(
    () => ignore(toggleFullscreen()),
    [toggleFullscreen],
  );
  const handleContextMenu = useCallback<
    (event: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void
  >(
    (event) => {
      event.preventDefault();

      if (showModernMenu) setMenuOpen(true);
    },
    [showModernMenu, setMenuOpen],
  );
  const handleSetJumpOpen = useCallback<() => void>(() => setJumpOpen(false), [setJumpOpen]);
  const handleSetAutoHide = useCallback<() => void>(() => setAutoHide(!autoHide), [autoHide]);
  const handleSetPlaylistOpen = useCallback<() => void>(
    () => setPlaylistOpen((previous) => !previous),
    [setPlaylistOpen],
  );
  const handleAddAudio = useCallback<() => void>(
    () => ignore(onAddExternalAudio()),
    [onAddExternalAudio],
  );
  const handleAddSubtitle = useCallback<() => void>(
    () => ignore(onAddExternalSubtitle()),
    [onAddExternalSubtitle],
  );
  const handleClose = useCallback<() => void>(() => setPanel(null), [setPanel]);

  return {
    handleAction,
    handleWheel,
    handleSetPanel,
    handleIgnore,
    handleContextMenu,
    handleSetJumpOpen,
    handleSetAutoHide,
    handleSetPlaylistOpen,
    handleAddAudio,
    handleAddSubtitle,
    handleClose,
  };
}

function useLogicPart4({
  showModernMenu,
  controlsReady,
  paused,
  tracks,
  chapters,
  playlistOpen,
  fullscreen,
  viewMode,
  alwaysOnTop,
  speed,
  eofMode,
  settings,
  playerStreamSession,
  playerStreamVariants,
  playerStreamLoading,
  playerStreamFailed,
  playerStreamSwitching,
  onPlayPause,
  onFilePrev,
  onFileNext,
  onSelectTrack,
  onSeekChapter,
  onSpeed,
  toggleFullscreen,
  applyViewMode,
  applyAlwaysOnTop,
  setPanel,
  setPlaylistOpen,
  handlePatchSettings,
  switchStreamVariant,
  switchStreamQuality,
  reloadStreamVariants,
  eofReached,
  ready,
  hasFile,
  hasShownFrame,
  panel,
  menuOpen,
  jumpOpen,
  diagnosticsOpen,
  finished,
  videoRef,
  setMenuOpen,
  onKeyboardAction,
  onVolume,
  setJumpOpen,
  autoHide,
  onAddExternalAudio,
  onAddExternalSubtitle,
}: {
  showModernMenu: boolean;
  controlsReady: boolean;
  paused: boolean;
  tracks: import("@/types/player/video.player").MpvTrack[];
  chapters: import("@/types/player/video.player").MpvChapter[];
  playlistOpen: boolean;
  fullscreen: boolean;
  viewMode: import("@/types/player/video.player").PlayerViewMode;
  alwaysOnTop: boolean;
  speed: number;
  eofMode: import("@/types/player/video.player").EndOfFileMode;
  settings: import("@/types/player/video.player").PlayerSettings;
  playerStreamSession: import("@/types/player/video.player").StreamOpen | null;
  playerStreamVariants: import("@/types/player/stream").StreamVariant[];
  playerStreamLoading: boolean;
  playerStreamFailed: boolean;
  playerStreamSwitching: boolean;
  onPlayPause: () => void;
  onFilePrev: () => void;
  onFileNext: () => void;
  onSelectTrack: (kind: "audio" | "sub") => (id: number | "no") => Promise<void>;
  onSeekChapter: (time: number) => void;
  onSpeed: (value: number) => void;
  toggleFullscreen: () => Promise<void>;
  applyViewMode: (mode: import("@/types/player/video.player").PlayerViewMode) => void;
  applyAlwaysOnTop: (value: boolean) => void;
  setPanel: React.Dispatch<
    React.SetStateAction<import("@/types/player/overlay.state").PlayerPanel>
  >;
  setPlaylistOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handlePatchSettings: (
    patch: Partial<import("@/types/player/video.player").PlayerSettings>,
  ) => void;
  switchStreamVariant: (variant: import("@/types/player/stream").StreamVariant) => Promise<boolean>;
  switchStreamQuality: (label: string) => Promise<boolean>;
  reloadStreamVariants: () => void;
  eofReached: boolean;
  ready: boolean;
  hasFile: boolean;
  hasShownFrame: boolean;
  panel: import("@/types/player/overlay.state").PlayerPanel;
  menuOpen: boolean;
  jumpOpen: boolean;
  diagnosticsOpen: boolean;
  finished: boolean;
  videoRef: React.RefObject<HTMLDivElement | null>;
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onKeyboardAction: (action: import("@/types/ui/keybinds").KeybindAction) => void;
  onVolume: (value: number) => void;
  setJumpOpen: React.Dispatch<React.SetStateAction<boolean>>;
  autoHide: boolean;
  onAddExternalAudio: () => Promise<void>;
  onAddExternalSubtitle: () => Promise<void>;
}) {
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

  const {
    handleAction,
    handleWheel,
    handleSetPanel,
    handleIgnore,
    handleContextMenu,
    handleSetJumpOpen,
    handleSetAutoHide,
    handleSetPlaylistOpen,
    handleAddAudio,
    handleAddSubtitle,
    handleClose,
  } = useLogicPart3({
    controlsReady,
    onKeyboardAction,
    onVolume,
    setPanel,
    toggleFullscreen,
    showModernMenu,
    setMenuOpen,
    setJumpOpen,
    autoHide,
    setPlaylistOpen,
    onAddExternalAudio,
    onAddExternalSubtitle,
  });

  return {
    eofPaused,
    cabinet,
    videoWrap,
    handleAction,
    handleWheel,
    handleSetPanel,
    handleIgnore,
    handleContextMenu,
    handleSetJumpOpen,
    handleSetAutoHide,
    handleSetPlaylistOpen,
    handleAddAudio,
    handleAddSubtitle,
    handleClose,
  };
}

function useLogicPart5({
  loadingFile,
  fileReadyRef,
  setLoadingFile,
  streamTracksPending,
  handleRestoreTracks,
  playlistOpen,
  consumeVideoDrag,
  settings,
  fileReady,
  failed,
  onPlayPause,
  hasPrev,
  hasNext,
  onFilePrev,
  onFileNext,
  playlistFocus,
  setPlaylistFocus,
  onPlayIndex,
}: {
  loadingFile: boolean;
  fileReadyRef: React.RefObject<boolean>;
  setLoadingFile: React.Dispatch<React.SetStateAction<boolean>>;
  streamTracksPending: boolean;
  handleRestoreTracks: () => void;
  playlistOpen: boolean;
  consumeVideoDrag: () => boolean;
  settings: import("@/types/player/video.player").PlayerSettings;
  fileReady: boolean;
  failed: boolean;
  onPlayPause: () => void;
  hasPrev: boolean;
  hasNext: boolean;
  onFilePrev: () => void;
  onFileNext: () => void;
  playlistFocus: number | null;
  setPlaylistFocus: React.Dispatch<React.SetStateAction<number | null>>;
  onPlayIndex: (index: number) => Promise<void>;
}) {
  useEffect(() => {
    if (!loadingFile) return;
    const task = scheduleTask("timeout", LOADING_TIMEOUT_MS, () => {
      if (fileReadyRef.current) setLoadingFile(false);
    });

    return () => task.cancel();
  }, [loadingFile, setLoadingFile, fileReadyRef]);

  useEffect(() => {
    if (!streamTracksPending) return;
    const task = scheduleTask("timeout", TRACK_RESTORE_MS, handleRestoreTracks);

    return () => task.cancel();
  }, [handleRestoreTracks, streamTracksPending]);

  usePlayerWatchProg({ playlistOpen });

  const handleVideoClick = useCallback<(event: ReactMouseEvent<HTMLDivElement>) => void>(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (consumeVideoDrag()) return;

      const condition2 =
        !settings.pauseOnVideoClick || event.button !== 0 || startsOnPlayerControl(event.target);

      if (condition2) {
        return;
      }

      if (!playbackAtoms.hasFile.get()) return;

      if (!fileReady || loadingFile || failed) return;
      onPlayPause();
    },
    [consumeVideoDrag, failed, fileReady, loadingFile, onPlayPause, settings.pauseOnVideoClick],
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

  const handlePatchSettings = useCallback<(patch: Partial<PlayerSettings>) => void>(
    (patch: Partial<PlayerSettings>) => {
      patchPlayerSettings(patch);
    },
    [],
  );

  const { nudgeOffset, onResetDelays } = usePlayerOffsets();

  const { onPlaylistFocus, onPlaylistActivate } = usePlaylistFocus({
    playlistOpen,
    playlistFocus,
    setPlaylistFocus,
    onPlayIndex,
  });

  return {
    handleVideoClick,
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
    handlePatchSettings,
    nudgeOffset,
    onResetDelays,
    onPlaylistFocus,
    onPlaylistActivate,
  };
}

function useLogicPart6({
  loadingFile,
  fileReadyRef,
  setLoadingFile,
  streamTracksPending,
  handleRestoreTracks,
  playlistOpen,
  consumeVideoDrag,
  settings,
  fileReady,
  failed,
  onPlayPause,
  hasPrev,
  hasNext,
  onFilePrev,
  onFileNext,
  playlistFocus,
  setPlaylistFocus,
  onPlayIndex,
  onVolume,
  onMute,
  onFrameStep,
  onToggleDiagnostics,
  onToggleCheatsheet,
  toggleFullscreen,
  applyAlwaysOnTop,
  applyViewMode,
  exitCinemaMode,
  onTogglePlaylist,
  onSpeedStep,
  onCycleTrack,
  onOpenJump,
  playerStream,
  showModernMenu,
  controlsReady,
  paused,
  tracks,
  chapters,
  fullscreen,
  viewMode,
  alwaysOnTop,
  speed,
  eofMode,
  onSelectTrack,
  onSpeed,
  setPanel,
  setPlaylistOpen,
  eofReached,
  ready,
  hasFile,
  hasShownFrame,
  panel,
  menuOpen,
  jumpOpen,
  diagnosticsOpen,
  finished,
  videoRef,
  setMenuOpen,
  setJumpOpen,
  autoHide,
  onAddExternalAudio,
  onAddExternalSubtitle,
}: {
  loadingFile: boolean;
  fileReadyRef: React.RefObject<boolean>;
  setLoadingFile: React.Dispatch<React.SetStateAction<boolean>>;
  streamTracksPending: boolean;
  handleRestoreTracks: () => void;
  playlistOpen: boolean;
  consumeVideoDrag: () => boolean;
  settings: import("@/types/player/video.player").PlayerSettings;
  fileReady: boolean;
  failed: boolean;
  onPlayPause: () => void;
  hasPrev: boolean;
  hasNext: boolean;
  onFilePrev: () => void;
  onFileNext: () => void;
  playlistFocus: number | null;
  setPlaylistFocus: React.Dispatch<React.SetStateAction<number | null>>;
  onPlayIndex: (index: number) => Promise<void>;
  onVolume: (value: number) => void;
  onMute: () => void;
  onFrameStep: (forward: boolean) => void;
  onToggleDiagnostics: () => void;
  onToggleCheatsheet: () => void;
  toggleFullscreen: () => Promise<void>;
  applyAlwaysOnTop: (value: boolean) => void;
  applyViewMode: (mode: import("@/types/player/video.player").PlayerViewMode) => void;
  exitCinemaMode: () => void;
  onTogglePlaylist: () => void;
  onSpeedStep: (direction: number) => void;
  onCycleTrack: (kind: "audio" | "sub") => void;
  onOpenJump: () => void;
  playerStream: import("@/types/player/player.stream").PlayerStream;
  showModernMenu: boolean;
  controlsReady: boolean;
  paused: boolean;
  tracks: import("@/types/player/video.player").MpvTrack[];
  chapters: import("@/types/player/video.player").MpvChapter[];
  fullscreen: boolean;
  viewMode: import("@/types/player/video.player").PlayerViewMode;
  alwaysOnTop: boolean;
  speed: number;
  eofMode: import("@/types/player/video.player").EndOfFileMode;
  onSelectTrack: (kind: "audio" | "sub") => (id: number | "no") => Promise<void>;
  onSpeed: (value: number) => void;
  setPanel: React.Dispatch<
    React.SetStateAction<import("@/types/player/overlay.state").PlayerPanel>
  >;
  setPlaylistOpen: React.Dispatch<React.SetStateAction<boolean>>;
  eofReached: boolean;
  ready: boolean;
  hasFile: boolean;
  hasShownFrame: boolean;
  panel: import("@/types/player/overlay.state").PlayerPanel;
  menuOpen: boolean;
  jumpOpen: boolean;
  diagnosticsOpen: boolean;
  finished: boolean;
  videoRef: React.RefObject<HTMLDivElement | null>;
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setJumpOpen: React.Dispatch<React.SetStateAction<boolean>>;
  autoHide: boolean;
  onAddExternalAudio: () => Promise<void>;
  onAddExternalSubtitle: () => Promise<void>;
}) {
  const {
    handleVideoClick,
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
    handlePatchSettings,
    nudgeOffset,
    onResetDelays,
    onPlaylistFocus,
    onPlaylistActivate,
  } = useLogicPart5({
    loadingFile,
    fileReadyRef,
    setLoadingFile,
    streamTracksPending,
    handleRestoreTracks,
    playlistOpen,
    consumeVideoDrag,
    settings,
    fileReady,
    failed,
    onPlayPause,
    hasPrev,
    hasNext,
    onFilePrev,
    onFileNext,
    playlistFocus,
    setPlaylistFocus,
    onPlayIndex,
  });

  const onKeyboardAction = usePlayerKeyActions({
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

  const {
    eofPaused,
    cabinet,
    videoWrap,
    handleAction,
    handleWheel,
    handleSetPanel,
    handleIgnore,
    handleContextMenu,
    handleSetJumpOpen,
    handleSetAutoHide,
    handleSetPlaylistOpen,
    handleAddAudio,
    handleAddSubtitle,
    handleClose,
  } = useLogicPart4({
    showModernMenu,
    controlsReady,
    paused,
    tracks,
    chapters,
    playlistOpen,
    fullscreen,
    viewMode,
    alwaysOnTop,
    speed,
    eofMode,
    settings,
    playerStreamSession,
    playerStreamVariants,
    playerStreamLoading,
    playerStreamFailed,
    playerStreamSwitching,
    onPlayPause,
    onFilePrev,
    onFileNext,
    onSelectTrack,
    onSeekChapter,
    onSpeed,
    toggleFullscreen,
    applyViewMode,
    applyAlwaysOnTop,
    setPanel,
    setPlaylistOpen,
    handlePatchSettings,
    switchStreamVariant,
    switchStreamQuality,
    reloadStreamVariants,
    eofReached,
    ready,
    hasFile,
    hasShownFrame,
    panel,
    menuOpen,
    jumpOpen,
    diagnosticsOpen,
    finished,
    videoRef,
    setMenuOpen,
    onKeyboardAction,
    onVolume,
    setJumpOpen,
    autoHide,
    onAddExternalAudio,
    onAddExternalSubtitle,
  });

  return {
    handleVideoClick,
    onScrub,
    onCommitSeek,
    onSeekTo,
    onMediaJump,
    onSkipChapter,
    handlePatchSettings,
    eofPaused,
    cabinet,
    videoWrap,
    handleAction,
    handleWheel,
    handleSetPanel,
    handleIgnore,
    handleContextMenu,
    handleSetJumpOpen,
    handleSetAutoHide,
    handleSetPlaylistOpen,
    handleAddAudio,
    handleAddSubtitle,
    handleClose,
  };
}

function useLogicPart7({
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
  markFileReady,
  streamNext,
  hasFile,
  retrySession,
  liveWatch,
  tracks,
  streamTracksPending,
  handleRestoreTracks,
}: {
  stream: import("@/types/player/video.player").StreamOpen | null;
  streamRoute: import("@/types/player/stream.route").StreamRouteGuard;
  syncMarginsRef: React.RefObject<(force?: boolean) => void>;
  resumeRef: React.RefObject<number | undefined>;
  initialWatchRef: React.RefObject<
    import("@/types/player/video.player").WatchState | null | undefined
  >;
  hwdecReloadRef: React.RefObject<import("@/types/player/resume").HwdecReload | null>;
  transitionRef: React.RefObject<import("@/types/player/transition").TransitionIntent | null>;
  loadEpochRef: React.RefObject<number>;
  setFinished: React.Dispatch<React.SetStateAction<boolean>>;
  setLoadingFile: React.Dispatch<React.SetStateAction<boolean>>;
  setFailed: React.Dispatch<React.SetStateAction<boolean>>;
  markFileReady: (ready: boolean) => void;
  streamNext: import("@/types/player/player.stream").PlayerStreamNext;
  hasFile: boolean;
  retrySession: () => void;
  liveWatch: import("@/types/player/video.player").PlaylistWatch | null;
  tracks: import("@/types/player/video.player").MpvTrack[];
  streamTracksPending: boolean;
  handleRestoreTracks: () => void;
}) {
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

function useLogicPart8() {
  const {
    t,
    path,
    network,
    mediaTitle,
    icyTitle,
    parseTitlesPlayer,
    hasFile,
    duration,
    paused,
    muted,
    speed,
    eofReached,
    playlistIndex,
    playlistCount,
    tracks,
    chapters,
    seekTarget,
    streamResume,
    pausedForCache,
    ready,
    eofMode,
    hwdec,
    seekMode,
    volume,
    autoHide,
    alwaysOnTop,
    profile,
    settings,
    playerType,
    playerContextMenu,
    showModernMenu,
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
    finished,
    setFinished,
    hasShownFrame,
    setHasShownFrame,
    streamTracksPending,
    setStreamTracksPend,
    resumeRef,
    initialWatchRef,
    hwdecReloadRef,
    transitionRef,
    loadEpochRef,
    frameReadyRef,
    fileReadyRef,
    fileReady,
    setFileReady,
  } = useLogicPart1();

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
    selectedAudio: selIntAudioIndex(tracks),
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
  const {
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
  } = useLogicPart2({
    path,
    stream,
    parseTitlesPlayer,
    network,
    mediaTitle,
    icyTitle,
    t,
    videoRef,
    hasFile,
    fileReady,
    loadingFile,
    failed,
    fileReadyRef,
    setFileReady,
    frameReadyRef,
    setLoadingFile,
    setStreamTracksPend,
    transitionRef,
    setFailed,
    setFinished,
    streamNext,
    hwdecReloadRef,
    loadEpochRef,
  });

  const { handleFileLoaded, handleRetryPlayer } = useLogicPart7({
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
    markFileReady,
    streamNext,
    hasFile,
    retrySession,
    liveWatch,
    tracks,
    streamTracksPending,
    handleRestoreTracks,
  });

  return {
    t,
    path,
    hasFile,
    duration,
    paused,
    muted,
    speed,
    eofReached,
    tracks,
    chapters,
    seekTarget,
    streamResume,
    pausedForCache,
    ready,
    eofMode,
    hwdec,
    seekMode,
    volume,
    autoHide,
    alwaysOnTop,
    profile,
    settings,
    playerType,
    playerContextMenu,
    showModernMenu,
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
    onToggleDiagnostics,
    onToggleCheatsheet,
    onTogglePlaylist,
    onOpenJump,
    finished,
    setFinished,
    hasShownFrame,
    setHasShownFrame,
    streamTracksPending,
    setStreamTracksPend,
    resumeRef,
    initialWatchRef,
    transitionRef,
    loadEpochRef,
    frameReadyRef,
    fileReadyRef,
    fileReady,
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
    stream,
    failed,
    setFailed,
    loadingFile,
    setLoadingFile,
    setLiveWatch,
    streamNext,
    playerStream,
    hasNext,
    hasPrev,
    dropAlert,
    showDropAlert,
    cursorHidden,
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
    handleFileLoaded,
    handleRetryPlayer,
  };
}
