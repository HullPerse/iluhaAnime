import type { MouseEvent as ReactMouseEvent } from "react";
import { cn } from "cn";
import {
  Captions,
  ChevronsLeft,
  ChevronsRight,
  ListVideo,
  Pause,
  Play,
  Square,
  SquareX,
  StepBack,
  StepForward,
} from "lucide-react";
import { useCallback, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { SEEK_STEP } from "@/config/settings/keybinds.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { PlayerStream } from "@/types/player/player.stream";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import type { PlayerBottomBarProps } from "@/types/core/bottom.modern";
import type { ChapterJumpDirection } from "@/types/core/chapter";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import { useCell, useDerived } from "@hullperse/hp_utils/react";
import { formatClock } from "@/lib/core/text/time.utils";
import { playbackAtoms, playbackIsLive } from "@/store/player.store";
import type { MpvChapter, MpvTrack } from "@/types/player/video.player";

import NeighborFileButton from "@/routes/components/player/media/neighbor.player";
import StreamControl from "@/routes/components/player/media/stream.player";
import Timeline from "@/routes/components/player/media/timeline.player";
import VolumeControl from "@/routes/components/player/media/volume.player";

const BOUNDARY_TIMEOUT = 2000;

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
  const { t } = useI18n();
  const playPauseTitle = useKeybindTitle(t("player.media.key.play.pause"), "player.playPause");
  const prevSeekTitle = useKeybindTitle(t("player.media.controls.backward"), "player.seekBackward");
  const nextSeekTitle = useKeybindTitle(t("player.media.controls.forward"), "player.seekForward");
  const playlistTitle = useKeybindTitle(t("player.media.playlist.toggle"), "player.togglePlaylist");
  const autoHideTitle = useKeybindTitle(
    t("player.media.key.autohide.toggle"),
    "player.toggleAutoHide",
  );
  const subCycleTitle = useKeybindTitle(
    t("player.media.key.subtitle.cycle"),
    "player.cycleSubtitle",
  );
  const timePos = useCell(playbackAtoms.timePos);
  const live = useDerived(playbackIsLive);
  const canStep = !live && tracks.some((track) => track.type === "video");
  const [boundary, setBoundary] = useState<string | null>(null);

  const showBoundaryMsg = useCallback<(message: string) => void>(
    (message: string) => {
      setBoundary(message);
      scheduleTask("timeout", BOUNDARY_TIMEOUT, () => setBoundary(null));
    },
    [setBoundary],
  );

  const runFileJump = useCallback<(direction: ChapterJumpDirection, forceFile: boolean) => void>(
    (direction: ChapterJumpDirection, forceFile: boolean) => {
      const edge = onMediaJump(direction, forceFile);

      if (edge) {
        showBoundaryMsg(
          t(edge === "first" ? "player.media.boundary.first" : "player.media.boundary.last"),
        );
      }
    },
    [onMediaJump, showBoundaryMsg, t],
  );

  const seekByStep = useCallback<(direction: 1 | -1) => void>(
    (direction: 1 | -1) => {
      const target = Math.max(
        0,
        Math.min(duration || Number.MAX_SAFE_INTEGER, timePos + direction * SEEK_STEP),
      );
      onSeekTo(target);
    },
    [duration, timePos, onSeekTo],
  );

  const handleRunFileJump = useCallback<
    (event: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => void
  >((event) => runFileJump(-1, event.shiftKey || event.ctrlKey), [runFileJump]);
  const handleActivate = useCallback<
    (event: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => void
  >((event) => runFileJump(1, event.shiftKey || event.ctrlKey), [runFileJump]);
  const handleSeekByStep = useCallback<() => void>(() => seekByStep(-1), [seekByStep]);
  const handleFrameStep = useCallback<() => void>(() => onFrameStep(false), [onFrameStep]);
  const handleClick = useCallback<() => void>(() => onFrameStep(true), [onFrameStep]);
  const handleButtonClick = useCallback<() => void>(() => seekByStep(1), [seekByStep]);

  return (
    <div className="flex flex-col">
      <renderParts.part3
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
      <renderParts.part4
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
        subCycleTitle={subCycleTitle}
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
        seekTarget={seekTarget}
      />
    </div>
  );
}

export default ModernControls;

const renderParts = {
  part1: renderPart1,
  part2: renderPart2,
  part3: renderPart3,
  part4: renderPart4,
};

function renderPart1({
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
}) {
  return (
    <>
      {boundary && (
        <div className="windows95-border bg-primary windows95-text absolute right-0 bottom-full z-(--z-dialog) mb-1 px-1 py-0.5 whitespace-nowrap">
          {boundary}
        </div>
      )}
      <section className="border-muted flex h-6 gap-1 border-r-2 px-1">
        <NeighborFileButton
          direction="prev"
          hasTarget={hasPrev}
          title={t("player.media.controls.previous.chapter")}
          ariaLabel={t("player.media.controls.previous.chapter")}
          onActivate={handleRunFileJump}
        />
        <Button
          size="icon"
          className="size-6"
          title={playPauseTitle}
          aria-label={t("player.media.controls.play")}
          onClick={onPlay}
          disabled={!paused}
        >
          <Play />
        </Button>
        <Button
          size="icon"
          className="size-6"
          title={playPauseTitle}
          aria-label={t("player.media.controls.pause")}
          onClick={onPause}
          disabled={paused}
        >
          <Pause />
        </Button>
        <NeighborFileButton
          direction="next"
          hasTarget={hasNext}
          title={t("player.media.controls.next.chapter")}
          ariaLabel={t("player.media.controls.next.chapter")}
          onActivate={handleActivate}
        />
      </section>

      <section className="border-muted flex h-6 gap-1 border-r-2 px-1">
        <Button
          size="icon"
          className="size-6"
          title={prevSeekTitle}
          aria-label={t("player.media.controls.backward")}
          onClick={handleSeekByStep}
          disabled={live || timePos === 0}
        >
          <ChevronsLeft />
        </Button>
        <Button
          size="icon"
          className="size-6"
          hint={t("player.media.key.frame.backward")}
          onClick={handleFrameStep}
          disabled={!canStep}
        >
          <StepBack />
        </Button>
        <Button
          size="icon"
          className="size-6"
          hint={t("player.media.key.frame.forward")}
          onClick={handleClick}
          disabled={!canStep}
        >
          <StepForward />
        </Button>
        <Button
          size="icon"
          className="size-6"
          title={nextSeekTitle}
          aria-label={t("player.media.controls.forward")}
          onClick={handleButtonClick}
          disabled={live || timePos === duration}
        >
          <ChevronsRight />
        </Button>
      </section>
    </>
  );
}

function renderPart2({
  subCycleTitle,
  t,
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
  live,
  seekTarget,
  timePos,
  duration,
}: {
  subCycleTitle: string;
  t: ReturnType<typeof useI18n>["t"];
  onCycleSub: () => void;
  tracks: import("@/types/player/video.player").MpvTrack[];
  playlistOpen: boolean;
  playlistTitle: string;
  onTogglePlaylist: () => void;
  stream: import("@/types/player/player.stream").PlayerStream;
  onPlayIndex: ((index: number) => Promise<void>) | undefined;
  immersive: boolean;
  autoHideTitle: string;
  onToggleAutoHide: () => void;
  autoHide: boolean;
  live: boolean;
  seekTarget: number | null;
  timePos: number;
  duration: number;
}) {
  return (
    <>
      <section className="border-muted flex h-6 gap-1 border-r-2 px-1">
        <Button
          size="icon"
          className="size-6"
          title={subCycleTitle}
          aria-label={t("player.media.controls.subtitles")}
          onClick={onCycleSub}
          disabled={!tracks.some((track) => track.type === "sub")}
        >
          <Captions className="size-4" />
        </Button>
        <Button
          size="icon"
          className={cn("size-6", playlistOpen && "bg-secondary text-white")}
          title={playlistTitle}
          aria-label={t("player.media.playlist.toggle")}
          onClick={onTogglePlaylist}
        >
          <ListVideo className="size-4" />
        </Button>
      </section>

      <StreamControl stream={stream} onPlayIndex={onPlayIndex} />

      {immersive && (
        <section className="border-muted flex h-6 gap-1 border-r-2 px-1">
          <Button
            size="icon"
            className="size-6"
            title={autoHideTitle}
            aria-label={t("player.media.key.autohide.toggle")}
            onClick={onToggleAutoHide}
          >
            <span className="text-xs font-bold">{autoHide ? <SquareX /> : <Square />}</span>
          </Button>
        </section>
      )}

      <section className="border-muted ml-auto flex h-6 items-center border-l-2 px-1">
        <span className="windows95-text text-xs tabular-nums">
          {live
            ? t("player.media.live")
            : `${formatClock(seekTarget ?? timePos)} / ${formatClock(duration)}`}
        </span>
      </section>
    </>
  );
}

function renderPart3({
  volume,
  muted,
  onVolume,
  onMute,
  duration,
  chapters,
  seekTarget,
  onScrub,
  onCommitSeek,
}: {
  volume: number;
  muted: boolean;
  onVolume: (volume: number) => void;
  onMute: () => void;
  duration: number;
  chapters: import("@/types/player/video.player").MpvChapter[];
  seekTarget: number | null;
  onScrub: (time: number) => void;
  onCommitSeek: (time: number) => void;
}) {
  return (
    <div className="flex flex-row items-center gap-1 px-1">
      <VolumeControl
        align="left"
        volume={volume}
        muted={muted}
        onVolume={onVolume}
        onMute={onMute}
      />
      <div className="min-w-0 flex-1">
        <Timeline
          duration={duration}
          chapters={chapters}
          seekTarget={seekTarget}
          onScrub={onScrub}
          onCommitSeek={onCommitSeek}
        />
      </div>
    </div>
  );
}

function renderPart4({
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
  tracks: import("@/types/player/video.player").MpvTrack[];
  playlistOpen: boolean;
  playlistTitle: string;
  onTogglePlaylist: () => void;
  stream: import("@/types/player/player.stream").PlayerStream;
  onPlayIndex: ((index: number) => Promise<void>) | undefined;
  immersive: boolean;
  autoHideTitle: string;
  onToggleAutoHide: () => void;
  autoHide: boolean;
  seekTarget: number | null;
}) {
  return (
    <main className="relative flex flex-row flex-wrap items-center gap-1 p-1">
      <renderParts.part1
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

      <renderParts.part2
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
