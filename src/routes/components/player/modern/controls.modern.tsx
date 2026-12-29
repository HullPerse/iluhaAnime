import { useModernControls } from "@/hooks/player/modern/controls.hook";
import type { PlayerStream } from "@/types/player/player.stream";
import type { PlayerBottomBarProps } from "@/types/core/bottom.modern";
import type { MpvChapter, MpvTrack } from "@/types/player/video.player";
import ModernTimeline from "@/routes/components/player/modern/controls/timeline.controls";
import ModernBar from "@/routes/components/player/modern/controls/bar.controls";

function ModernControls({
  paused,
  duration,
  chapters,
  tracks,
  hasPrev,
  hasNext,
  immersive,
  autoHide,
  volume,
  muted,
  playlistOpen,
  seekTarget,
  onPlay,
  onPlayIndex,
  onPause,
  onSeekTo,
  onScrub,
  onCommitSeek,
  onMediaJump,
  onFrameStep,
  onCycleSub,
  onVolume,
  onMute,
  onToggleAutoHide,
  onTogglePlaylist,
  stream,
}: {
  paused: boolean;
  duration: number;
  chapters: MpvChapter[];
  tracks: MpvTrack[];
  hasPrev: boolean;
  hasNext: boolean;
  immersive: boolean;
  autoHide: boolean;
  volume: number;
  muted: boolean;
  playlistOpen: boolean;
  seekTarget: number | null;
  onPlay: () => void;
  onPlayIndex?: (index: number) => Promise<void>;
  onPause: () => void;
  onSeekTo: (seconds: number) => void;
  onScrub: (time: number) => void;
  onCommitSeek: (time: number) => void;
  onMediaJump: PlayerBottomBarProps["onMediaJump"];
  onFrameStep: (forward: boolean) => void;
  onCycleSub: () => void;
  onVolume: (volume: number) => void;
  onMute: () => void;
  onToggleAutoHide: () => void;
  onTogglePlaylist: () => void;
  stream: PlayerStream;
}) {
  const model = useModernControls({ tracks, duration, onMediaJump, onSeekTo, onFrameStep });

  return (
    <div className="flex flex-col">
      <ModernTimeline
        volume={volume}
        muted={muted}
        onVolume={onVolume}
        onMute={onMute}
        duration={duration}
        chapters={chapters}
        seekTarget={seekTarget}
        onScrub={onScrub}
        onCommitSeek={onCommitSeek}
      />
      <ModernBar
        boundary={model.boundary}
        hasPrev={hasPrev}
        t={model.t}
        handleRunFileJump={model.handleRunFileJump}
        playPauseTitle={model.playPauseTitle}
        onPlay={onPlay}
        paused={paused}
        onPause={onPause}
        hasNext={hasNext}
        handleActivate={model.handleActivate}
        prevSeekTitle={model.prevSeekTitle}
        handleSeekByStep={model.handleSeekByStep}
        live={model.live}
        timePos={model.timePos}
        handleFrameStep={model.handleFrameStep}
        canStep={model.canStep}
        handleClick={model.handleClick}
        nextSeekTitle={model.nextSeekTitle}
        handleButtonClick={model.handleButtonClick}
        duration={duration}
        subCycleTitle={model.subCycleTitle}
        onCycleSub={onCycleSub}
        tracks={tracks}
        playlistOpen={playlistOpen}
        playlistTitle={model.playlistTitle}
        onTogglePlaylist={onTogglePlaylist}
        stream={stream}
        onPlayIndex={onPlayIndex}
        immersive={immersive}
        autoHideTitle={model.autoHideTitle}
        onToggleAutoHide={onToggleAutoHide}
        autoHide={autoHide}
        seekTarget={seekTarget}
      />
    </div>
  );
}

export default ModernControls;
