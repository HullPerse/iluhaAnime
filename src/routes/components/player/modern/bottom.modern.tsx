import type { PlayerBottomBarProps } from "@/types/core/bottom.modern";

import Controls from "@/routes/components/player/media/controls.player";
import PlayerSlimBar from "@/routes/components/player/media/slim.player";
import Timeline from "@/routes/components/player/media/timeline.player";
import ModernControls from "@/routes/components/player/modern/controls.modern";

function PlayerBottomBar(props: PlayerBottomBarProps) {
  const {
    variant,
    playerType,
    hasFile,
    paused,
    duration,
    chapters,
    tracks,
    hasPrev,
    hasNext,
    immersive,
    autoHide,
    speed,
    volume,
    muted,
    playlistOpen,
    seekTarget,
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
    onToggleAutoHide,
    onTogglePlaylist,
    onSelectAudio,
    onSelectSub,
    onAddAudio,
    onAddSubtitle,
    hideTracks,
    stream,
  } = props;

  if (variant === "slim") {
    return (
      <PlayerSlimBar
        paused={paused}
        hasFile={hasFile}
        duration={duration}
        chapters={chapters}
        seekTarget={seekTarget}
        onPlayPause={onPlayPause}
        onScrub={onScrub}
        onCommitSeek={onCommitSeek}
      />
    );
  }

  if (playerType === "modern") {
    return (
      <ModernControls
        paused={paused}
        duration={duration}
        chapters={chapters}
        tracks={tracks}
        hasPrev={hasPrev}
        hasNext={hasNext}
        immersive={immersive}
        autoHide={autoHide}
        volume={volume}
        muted={muted}
        playlistOpen={playlistOpen}
        seekTarget={seekTarget}
        onPlay={onPlay}
        onPlayIndex={onPlayIndex}
        onPause={onPause}
        onSeekTo={onSeekTo}
        onScrub={onScrub}
        onCommitSeek={onCommitSeek}
        onMediaJump={onMediaJump}
        onFrameStep={onFrameStep}
        onCycleSub={onCycleSub}
        onVolume={onVolume}
        onMute={onMute}
        onToggleAutoHide={onToggleAutoHide}
        onTogglePlaylist={onTogglePlaylist}
        stream={stream}
      />
    );
  }

  return (
    <>
      <Timeline
        duration={duration}
        chapters={chapters}
        seekTarget={seekTarget}
        onScrub={onScrub}
        onCommitSeek={onCommitSeek}
      />
      <Controls
        paused={paused}
        duration={duration}
        tracks={tracks}
        hasPrev={hasPrev}
        hasNext={hasNext}
        immersive={immersive}
        autoHide={autoHide}
        speed={speed}
        volume={volume}
        muted={muted}
        playlistOpen={playlistOpen}
        onPlay={onPlay}
        onPlayIndex={onPlayIndex}
        onPause={onPause}
        onSeekTo={onSeekTo}
        onMediaJump={onMediaJump}
        onFileNext={onFileNext}
        onSpeed={onSpeed}
        onVolume={onVolume}
        onMute={onMute}
        onToggleAutoHide={onToggleAutoHide}
        onTogglePlaylist={onTogglePlaylist}
        onSelectAudio={onSelectAudio}
        onSelectSub={onSelectSub}
        onAddAudio={onAddAudio}
        onAddSubtitle={onAddSubtitle}
        hideTracks={hideTracks}
        stream={stream}
      />
    </>
  );
}

export default PlayerBottomBar;
