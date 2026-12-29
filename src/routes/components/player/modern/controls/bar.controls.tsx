import { useI18n } from "@/hooks/i18n.hook";
import type { PlayerStream } from "@/types/player/player.stream";
import type { MpvTrack } from "@/types/player/video.player";
import ModernTransport from "@/routes/components/player/modern/controls/transport.controls";
import ModernOptions from "@/routes/components/player/modern/controls/options.controls";

function ModernBar({
  boundary,
  hasPrev,
  t,
  handleRunFileJump,
  playPauseTitle,
  onPlay,
  paused,
  onPause,
  hasNext,
  handleActivate,
  prevSeekTitle,
  handleSeekByStep,
  live,
  timePos,
  handleFrameStep,
  canStep,
  handleClick,
  nextSeekTitle,
  handleButtonClick,
  duration,
  subCycleTitle,
  onCycleSub,
  tracks,
  playlistOpen,
  playlistTitle,
  onTogglePlaylist,
  stream,
  onPlayIndex,
  immersive,
  autoHideTitle,
  onToggleAutoHide,
  autoHide,
  seekTarget,
}: {
  boundary: string | null;
  hasPrev: boolean;
  t: ReturnType<typeof useI18n>["t"];
  handleRunFileJump: (event: React.MouseEvent<HTMLButtonElement, MouseEvent>) => void;
  playPauseTitle: string;
  onPlay: () => void;
  paused: boolean;
  onPause: () => void;
  hasNext: boolean;
  handleActivate: (event: React.MouseEvent<HTMLButtonElement, MouseEvent>) => void;
  prevSeekTitle: string;
  handleSeekByStep: () => void;
  live: boolean;
  timePos: number;
  handleFrameStep: () => void;
  canStep: boolean;
  handleClick: () => void;
  nextSeekTitle: string;
  handleButtonClick: () => void;
  duration: number;
  subCycleTitle: string;
  onCycleSub: () => void;
  tracks: MpvTrack[];
  playlistOpen: boolean;
  playlistTitle: string;
  onTogglePlaylist: () => void;
  stream: PlayerStream;
  onPlayIndex: ((index: number) => Promise<void>) | undefined;
  immersive: boolean;
  autoHideTitle: string;
  onToggleAutoHide: () => void;
  autoHide: boolean;
  seekTarget: number | null;
}) {
  return (
    <main className="relative flex flex-row flex-wrap items-center gap-1 p-1">
      <ModernTransport
        boundary={boundary}
        hasPrev={hasPrev}
        t={t}
        handleRunFileJump={handleRunFileJump}
        playPauseTitle={playPauseTitle}
        onPlay={onPlay}
        paused={paused}
        onPause={onPause}
        hasNext={hasNext}
        handleActivate={handleActivate}
        prevSeekTitle={prevSeekTitle}
        handleSeekByStep={handleSeekByStep}
        live={live}
        timePos={timePos}
        handleFrameStep={handleFrameStep}
        canStep={canStep}
        handleClick={handleClick}
        nextSeekTitle={nextSeekTitle}
        handleButtonClick={handleButtonClick}
        duration={duration}
      />

      <ModernOptions
        subCycleTitle={subCycleTitle}
        t={t}
        onCycleSub={onCycleSub}
        tracks={tracks}
        playlistOpen={playlistOpen}
        playlistTitle={playlistTitle}
        onTogglePlaylist={onTogglePlaylist}
        stream={stream}
        onPlayIndex={onPlayIndex}
        immersive={immersive}
        autoHideTitle={autoHideTitle}
        onToggleAutoHide={onToggleAutoHide}
        autoHide={autoHide}
        live={live}
        seekTarget={seekTarget}
        timePos={timePos}
        duration={duration}
      />
    </main>
  );
}

export default ModernBar;
