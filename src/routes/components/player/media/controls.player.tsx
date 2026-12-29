import { useControlsActions } from "@/hooks/player/controls/actions.hook";
import { useControlsState } from "@/hooks/player/controls/state.hook";
import type { PlayerStream } from "@/types/player/player.stream";
import type { PlayerBottomBarProps } from "@/types/core/bottom.modern";
import type { MpvTrack } from "@/types/player/video.player";
import PlayControls from "@/routes/components/player/media/controls/play.controls";
import SpeedControls from "@/routes/components/player/media/controls/speed.controls";

function Controls({
  paused,
  duration,
  tracks,
  hasPrev,
  hasNext,
  immersive,
  autoHide,
  speed,
  volume,
  muted,
  playlistOpen,
  onPlay,
  onPlayIndex,
  onPause,
  onSeekTo,
  onMediaJump,
  onFileNext,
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
}: {
  paused: boolean;
  duration: number;
  tracks: MpvTrack[];
  hasPrev: boolean;
  hasNext: boolean;
  immersive: boolean;
  autoHide: boolean;
  speed: number;
  volume: number;
  muted: boolean;
  playlistOpen: boolean;
  onPlay: () => void;
  onPlayIndex?: (index: number) => Promise<void>;
  onPause: () => void;
  onSeekTo: (seconds: number) => void;
  onMediaJump: PlayerBottomBarProps["onMediaJump"];
  onFileNext: () => void;
  onSpeed: (speed: number) => void;
  onVolume: (volume: number) => void;
  onMute: () => void;
  onToggleAutoHide: () => void;
  onTogglePlaylist: () => void;
  onSelectAudio: (id: number | "no") => void;
  onSelectSub: (id: number | "no") => void;
  onAddAudio: () => void;
  onAddSubtitle: () => void;
  hideTracks?: boolean;
  stream: PlayerStream;
}) {
  const state = useControlsState({ onMediaJump });
  const actions = useControlsActions({
    t: state.t,
    setSpeedOpen: state.setSpeedOpen,
    speedOpen: state.speedOpen,
    showBoundaryMsg: state.showBoundaryMsg,
    runFileJump: state.runFileJump,
    duration,
    onSeekTo,
    hasNext,
    onFileNext,
  });

  return (
    <main className="relative flex flex-row flex-wrap items-center gap-1 p-1">
      <PlayControls
        boundary={state.boundary}
        playPauseTitle={state.playPauseTitle}
        t={state.t}
        onPlay={onPlay}
        paused={paused}
        onPause={onPause}
        prevSeekTitle={state.prevSeekTitle}
        handleBackward={actions.handleBackward}
        live={state.live}
        atStart={state.atStart}
        nextSeekTitle={state.nextSeekTitle}
        handleForward={actions.handleForward}
        atEnd={state.atEnd}
        streaming={state.streaming}
        handleClick={actions.handleClick}
        hasNext={hasNext}
        hasPrev={hasPrev}
        handleRunFileJump={actions.handleRunFileJump}
        handleActivate={actions.handleActivate}
      />

      <SpeedControls
        speedRef={state.speedRef}
        t={state.t}
        handleSetSpeedOpen={actions.handleSetSpeedOpen}
        live={state.live}
        speed={speed}
        speedOpen={state.speedOpen}
        onSpeed={onSpeed}
        setSpeedOpen={state.setSpeedOpen}
        stream={stream}
        onPlayIndex={onPlayIndex}
        playlistOpen={playlistOpen}
        playlistTitle={state.playlistTitle}
        onTogglePlaylist={onTogglePlaylist}
        hideTracks={hideTracks}
        streaming={state.streaming}
        tracks={tracks}
        onSelectAudio={onSelectAudio}
        onSelectSub={onSelectSub}
        onAddAudio={onAddAudio}
        onAddSubtitle={onAddSubtitle}
        immersive={immersive}
        autoHideTitle={state.autoHideTitle}
        onToggleAutoHide={onToggleAutoHide}
        autoHide={autoHide}
        volume={volume}
        muted={muted}
        onVolume={onVolume}
        onMute={onMute}
      />
    </main>
  );
}

export default Controls;
