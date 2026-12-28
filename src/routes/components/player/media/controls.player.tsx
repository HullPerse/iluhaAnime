import type { MouseEvent as ReactMouseEvent } from "react";
import { cn } from "cn";
import {
  ChevronsLeft,
  ChevronsRight,
  ListVideo,
  Pause,
  Play,
  SkipForward,
  Square,
  SquareX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { SEEK_STEP } from "@/config/settings/keybinds.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { PlayerStream } from "@/types/player/player.stream";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import type { PlayerBottomBarProps } from "@/types/core/bottom.modern";
import type { ChapterJumpDirection } from "@/types/core/chapter";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import { PLAYER_SPEEDS as SPEEDS } from "@/lib/core/player/speed.utils";
import { useCell, useDerived } from "@hullperse/hp_utils/react";
import {
  playbackAtEnd,
  playbackAtStart,
  playbackAtoms,
  playbackIsLive,
  streamSession,
} from "@/store/player.store";
import type { MpvTrack } from "@/types/player/video.player";

import NeighborFileButton from "@/routes/components/player/media/neighbor.player";
import StreamControl from "@/routes/components/player/media/stream.player";
import Tracks from "@/routes/components/player/media/tracks.player";
import VolumeControl from "@/routes/components/player/media/volume.player";

const BOUNDARY_TIMEOUT = 2000;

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
  const { t } = useI18n();
  const playPauseTitle = useKeybindTitle(t("player.media.key.play.pause"), "player.playPause");
  const prevSeekTitle = useKeybindTitle(t("player.media.controls.backward"), "player.seekBackward");
  const nextSeekTitle = useKeybindTitle(t("player.media.controls.forward"), "player.seekForward");
  const playlistTitle = useKeybindTitle(t("player.media.playlist.toggle"), "player.togglePlaylist");
  const autoHideTitle = useKeybindTitle(
    t("player.media.key.autohide.toggle"),
    "player.toggleAutoHide",
  );
  const atStart = useDerived(playbackAtStart);
  const live = useDerived(playbackIsLive);
  const atEnd = useDerived(playbackAtEnd);
  const streaming = useCell(streamSession);
  const [speedOpen, setSpeedOpen] = useState<boolean>(false);
  const [boundary, setBoundary] = useState<string | null>(null);
  const speedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!speedOpen) return;
    const onDown = (event: MouseEvent) => {
      const condition =
        speedRef.current &&
        event.target instanceof Node &&
        !speedRef.current.contains(event.target);

      if (condition) {
        setSpeedOpen(false);
      }
    };

    document.addEventListener("mousedown", onDown);

    return () => document.removeEventListener("mousedown", onDown);
  }, [speedOpen]);

  useEffect(() => {
    if (!boundary) return;
    const task = scheduleTask("timeout", BOUNDARY_TIMEOUT, () => setBoundary(null));

    return () => task.cancel();
  }, [boundary]);

  const showBoundaryMsg = useCallback<(message: string) => void>(
    (message: string) => {
      setBoundary(message);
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

  const seekByStep = (direction: 1 | -1) => {
    const target = Math.max(
      0,
      Math.min(
        duration || Number.MAX_SAFE_INTEGER,
        playbackAtoms.timePos.get() + direction * SEEK_STEP,
      ),
    );
    onSeekTo(target);
  };

  const handleForward = () => seekByStep(1);

  const handleBackward = () => seekByStep(-1);

  const handleClick = useCallback<() => void>(() => {
    if (!hasNext) showBoundaryMsg(t("stream.noNextEpisode"));
    else onFileNext();
  }, [hasNext, showBoundaryMsg, t, onFileNext]);
  const handleRunFileJump = useCallback<
    (event: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => void
  >((event) => runFileJump(-1, event.shiftKey || event.ctrlKey), [runFileJump]);
  const handleActivate = useCallback<
    (event: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => void
  >((event) => runFileJump(1, event.shiftKey || event.ctrlKey), [runFileJump]);
  const handleSetSpeedOpen = useCallback<() => void>(
    () => setSpeedOpen(!speedOpen),
    [setSpeedOpen, speedOpen],
  );

  return (
    <main className="relative flex flex-row flex-wrap items-center gap-1 p-1">
      <renderParts.part1
        boundary={boundary}
        playPauseTitle={playPauseTitle}
        t={t}
        onPlay={onPlay}
        paused={paused}
        onPause={onPause}
        prevSeekTitle={prevSeekTitle}
        handleBackward={handleBackward}
        live={live}
        atStart={atStart}
        nextSeekTitle={nextSeekTitle}
        handleForward={handleForward}
        atEnd={atEnd}
        streaming={streaming}
        handleClick={handleClick}
        hasNext={hasNext}
        hasPrev={hasPrev}
        handleRunFileJump={handleRunFileJump}
        handleActivate={handleActivate}
      />

      <renderParts.part2
        speedRef={speedRef}
        t={t}
        handleSetSpeedOpen={handleSetSpeedOpen}
        live={live}
        speed={speed}
        speedOpen={speedOpen}
        onSpeed={onSpeed}
        setSpeedOpen={setSpeedOpen}
        stream={stream}
        onPlayIndex={onPlayIndex}
        playlistOpen={playlistOpen}
        playlistTitle={playlistTitle}
        onTogglePlaylist={onTogglePlaylist}
        hideTracks={hideTracks}
        streaming={streaming}
        tracks={tracks}
        onSelectAudio={onSelectAudio}
        onSelectSub={onSelectSub}
        onAddAudio={onAddAudio}
        onAddSubtitle={onAddSubtitle}
        immersive={immersive}
        autoHideTitle={autoHideTitle}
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

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  boundary,
  playPauseTitle,
  t,
  onPlay,
  paused,
  onPause,
  prevSeekTitle,
  handleBackward,
  live,
  atStart,
  nextSeekTitle,
  handleForward,
  atEnd,
  streaming,
  handleClick,
  hasNext,
  hasPrev,
  handleRunFileJump,
  handleActivate,
}: {
  boundary: string | null;
  playPauseTitle: string;
  t: ReturnType<typeof useI18n>["t"];
  onPlay: () => void;
  paused: boolean;
  onPause: () => void;
  prevSeekTitle: string;
  handleBackward: () => void;
  live: boolean;
  atStart: boolean;
  nextSeekTitle: string;
  handleForward: () => void;
  atEnd: boolean;
  streaming: import("@/types/player/video.player").StreamOpen | null;
  handleClick: () => void;
  hasNext: boolean;
  hasPrev: boolean;
  handleRunFileJump: (event: React.MouseEvent<HTMLButtonElement, MouseEvent>) => void;
  handleActivate: (event: React.MouseEvent<HTMLButtonElement, MouseEvent>) => void;
}) {
  return (
    <>
      {boundary && (
        <div className="windows95-border bg-primary windows95-text absolute right-0 bottom-full z-(--z-dialog) mb-1 px-1 py-0.5 whitespace-nowrap">
          {boundary}
        </div>
      )}
      <section className="border-muted flex h-6 w-15 gap-1 border-r-2">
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
      </section>

      <section className="border-muted flex h-6 w-15 gap-1 border-r-2">
        <Button
          size="icon"
          className="size-6"
          title={prevSeekTitle}
          aria-label={t("player.media.controls.backward")}
          onClick={handleBackward}
          disabled={live || atStart}
        >
          <ChevronsLeft />
        </Button>
        <Button
          size="icon"
          className="size-6"
          title={nextSeekTitle}
          aria-label={t("player.media.controls.forward")}
          onClick={handleForward}
          disabled={live || atEnd}
        >
          <ChevronsRight />
        </Button>
      </section>

      {streaming !== null ? (
        <section className="border-muted flex h-6 gap-1 border-r-2 px-1">
          <Button
            size="icon"
            className="size-6"
            hint={t("player.media.skip.next.episode")}
            onClick={handleClick}
            disabled={!hasNext}
          >
            <SkipForward className="size-4" />
          </Button>
        </section>
      ) : (
        <section className="border-muted flex h-6 gap-1 border-r-2 px-1">
          <NeighborFileButton
            direction="prev"
            hasTarget={hasPrev}
            title={t("player.media.controls.previous.chapter")}
            ariaLabel={t("player.media.controls.previous.chapter")}
            onActivate={handleRunFileJump}
          />
          <NeighborFileButton
            direction="next"
            hasTarget={hasNext}
            title={t("player.media.controls.next.chapter")}
            ariaLabel={t("player.media.controls.next.chapter")}
            onActivate={handleActivate}
          />
        </section>
      )}
    </>
  );
}

function renderPart2({
  speedRef,
  t,
  handleSetSpeedOpen,
  live,
  speed,
  speedOpen,
  onSpeed,
  setSpeedOpen,
  stream,
  onPlayIndex,
  playlistOpen,
  playlistTitle,
  onTogglePlaylist,
  hideTracks,
  streaming,
  tracks,
  onSelectAudio,
  onSelectSub,
  onAddAudio,
  onAddSubtitle,
  immersive,
  autoHideTitle,
  onToggleAutoHide,
  autoHide,
  volume,
  muted,
  onVolume,
  onMute,
}: {
  speedRef: React.RefObject<HTMLDivElement | null>;
  t: ReturnType<typeof useI18n>["t"];
  handleSetSpeedOpen: () => void;
  live: boolean;
  speed: number;
  speedOpen: boolean;
  onSpeed: (speed: number) => void;
  setSpeedOpen: React.Dispatch<React.SetStateAction<boolean>>;
  stream: import("@/types/player/player.stream").PlayerStream;
  onPlayIndex: ((index: number) => Promise<void>) | undefined;
  playlistOpen: boolean;
  playlistTitle: string;
  onTogglePlaylist: () => void;
  hideTracks: boolean | undefined;
  streaming: import("@/types/player/video.player").StreamOpen | null;
  tracks: import("@/types/player/video.player").MpvTrack[];
  onSelectAudio: (id: number | "no") => void;
  onSelectSub: (id: number | "no") => void;
  onAddAudio: () => void;
  onAddSubtitle: () => void;
  immersive: boolean;
  autoHideTitle: string;
  onToggleAutoHide: () => void;
  autoHide: boolean;
  volume: number;
  muted: boolean;
  onVolume: (volume: number) => void;
  onMute: () => void;
}) {
  return (
    <>
      <section className="border-muted flex h-6 items-center gap-0.5 border-r-2 px-1">
        <div ref={speedRef} className="relative flex w-full items-center">
          <Button
            className="h-5 w-10 px-1"
            variant="default"
            title={t("player.media.osd.speed")}
            aria-label={t("player.media.osd.speed")}
            onClick={handleSetSpeedOpen}
            disabled={live}
          >
            {`${speed}x`}
          </Button>
          {speedOpen && !live && (
            <div className="windows95-border bg-primary absolute bottom-full left-0 z-(--z-dialog) mb-0.5 w-20">
              {SPEEDS.map((rate) => (
                <Button
                  key={rate}
                  className={cn(
                    "flex w-full p-1 whitespace-nowrap",
                    speed === rate && "bg-secondary text-white",
                  )}
                  onClick={() => {
                    onSpeed(rate);
                    setSpeedOpen(false);
                  }}
                >
                  {`${rate}x`}
                </Button>
              ))}
            </div>
          )}
        </div>
      </section>

      <StreamControl stream={stream} onPlayIndex={onPlayIndex} />

      <section className="border-muted flex h-6 items-center gap-0.5 border-r-2 px-1">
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

      {hideTracks !== true && streaming === null && tracks.length > 0 && (
        <Tracks
          tracks={tracks}
          onSelectAudio={onSelectAudio}
          onSelectSub={onSelectSub}
          onAddAudio={onAddAudio}
          onAddSubtitle={onAddSubtitle}
        />
      )}

      {immersive && (
        <section className="border-muted flex h-6 gap-1 border-l-2 px-1">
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

      <VolumeControl volume={volume} muted={muted} onVolume={onVolume} onMute={onMute} />
    </>
  );
}
