import { SmallLoader } from "@/components/shared/loader/small.loader";
import type { usePlayerModel } from "@/hooks/player/model.hook";
import { shouldShowEmptyPlayer, shouldShowLoadSpinner } from "@/lib/core/ui/loading.utils";
import { videoSurfaceClass } from "@/lib/player/player.chrome.utils";

import PlayerBezel from "@/routes/components/player/bezel.player";
import BufferingOverlay from "@/routes/components/player/media/buffering.player";
import DiagnosticsOverlay from "@/routes/components/player/media/diagnostics.player";
import EmptyPlayer from "@/routes/components/player/media/empty.player";
import { PlayerFadeOverlay } from "@/routes/components/player/media/fade.player";
import JumpToTime from "@/routes/components/player/media/jump.player";
import OsdOverlay from "@/routes/components/player/media/offset.player";
import SkipButton from "@/routes/components/player/media/skip.player";
import PlayerStatus from "@/routes/components/player/media/status.player";

export function PlayerViewport({ player }: { player: ReturnType<typeof usePlayerModel> }) {
  const {
    state: {
      t,
      hasFile,
      tracks,
      fileReady,
      alwaysOnTop,
      pausedForCache,
      diagnosticsOpen,
      hasShownFrame,
      jumpOpen,
      finished,
      duration,
      chapters,
    },
    env: {
      videoRef,
      failed,
      loadingFile,
      dropAlert,
      hasNext,
      immersive,
      stream,
      onVideoMouseDown,
      onVideoMouseMove,
      onVideoMouseUp,
    },
    playback: { controlsReady, restart, onFileNext, close },
    interactions: { handleVideoClick, onSkipChapter, onSeekTo },
    input: { handleContextMenu, handleSetJumpOpen },
    load: { handleRetryPlayer },
    chrome: { eofPaused, cabinet },
  } = player;

  return (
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
      <BufferingOverlay visible={hasFile && !failed && !loadingFile && pausedForCache === true} />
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

      {shouldShowEmptyPlayer(hasFile, loadingFile, failed, hasShownFrame) && <EmptyPlayer />}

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
    </div>
  );
}
