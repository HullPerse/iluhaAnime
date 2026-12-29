import type { usePlayerModel } from "@/hooks/player/model.hook";
import { barClass, hideDefaultTracks } from "@/lib/player/player.chrome.utils";

import PlayerBottomBar from "@/routes/components/player/modern/bottom.modern";

export function PlayerControlsBar({ player }: { player: ReturnType<typeof usePlayerModel> }) {
  const {
    state: {
      playerType,
      hasFile,
      paused,
      duration,
      chapters,
      tracks,
      autoHide,
      speed,
      volume,
      muted,
      playlistOpen,
      seekTarget,
      streamResume,
      playerContextMenu,
    },
    env: { immersive, barsHidden, chrome, hasPrev, hasNext, playerStream },
    playback: {
      controlsReady,
      onPlay,
      onPlayIndex,
      onPause,
      onPlayPause,
      onFileNext,
      onFrameStep,
      onCycleSub,
      onSpeed,
      onVolume,
      onMute,
      onSelectTrack,
    },
    interactions: { onSeekTo, onScrub, onCommitSeek, onMediaJump },
    input: { handleSetAutoHide, handleSetPlaylistOpen, handleAddAudio, handleAddSubtitle },
  } = player;

  return (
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
  );
}
