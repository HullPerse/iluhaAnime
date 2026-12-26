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
import { useState } from "react";

import { Button } from "@/components/ui/button.component";
import { SEEK_STEP } from "@/config/settings/keybinds.config";
import { useI18n } from "@/hooks/i18n.hook";
import type { PlayerStream } from "@/types/player/playerStream";
import { useKeybindTitle } from "@/hooks/keybindTitle.hook";
import type { PlayerBottomBarProps } from "@/types/core/bottom.modern";
import type { ChapterJumpDirection } from "@/types/core/chapter";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import { useCell, useDerived } from "@hullperse/hp_utils/react";
import { formatClock } from "@/lib/core/text/time.utils";
import { playbackAtoms, playbackIsLive } from "@/store/player.store";
import type { MpvChapter, MpvTrack } from "@/types/player/videoPlayer";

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
    "player.toggleAutoHide"
  );
  const subCycleTitle = useKeybindTitle(
    t("player.media.key.subtitle.cycle"),
    "player.cycleSubtitle"
  );
  const timePos = useCell(playbackAtoms.timePos);
  const live = useDerived(playbackIsLive);
  const canStep = !live && tracks.some((track) => track.type === "video");
  const [boundary, setBoundary] = useState<string | null>(null);

  const showBoundaryMsg = (message: string) => {
    setBoundary(message);
    scheduleTask("timeout", BOUNDARY_TIMEOUT, () => setBoundary(null));
  };

  const runFileJump = (direction: ChapterJumpDirection, forceFile: boolean) => {
    const edge = onMediaJump(direction, forceFile);

    if (edge)
      showBoundaryMsg(
        t(edge === "first" ? "player.media.boundary.first" : "player.media.boundary.last")
      );
  };

  const seekByStep = (direction: 1 | -1) => {
    const target = Math.max(
      0,
      Math.min(duration || Number.MAX_SAFE_INTEGER, timePos + direction * SEEK_STEP)
    );
    onSeekTo(target);
  };

  return (
    <div className="flex flex-col">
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
      <main className="relative flex flex-row items-center gap-1 p-1">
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
            onActivate={(event) => runFileJump(-1, event.shiftKey || event.ctrlKey)}
          />
          <Button
            size="icon"
            className="size-6"
            title={playPauseTitle}
            aria-label={t("player.media.key.play.pause")}
            onClick={onPlay}
            disabled={!paused}
          >
            <Play />
          </Button>
          <Button
            size="icon"
            className="size-6"
            title={playPauseTitle}
            aria-label={t("player.media.key.play.pause")}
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
            onActivate={(event) => runFileJump(1, event.shiftKey || event.ctrlKey)}
          />
        </section>

        <section className="border-muted flex h-6 gap-1 border-r-2 px-1">
          <Button
            size="icon"
            className="size-6"
            title={prevSeekTitle}
            aria-label={t("player.media.controls.backward")}
            onClick={() => seekByStep(-1)}
            disabled={live || timePos === 0}
          >
            <ChevronsLeft />
          </Button>
          <Button
            size="icon"
            className="size-6"
            hint={t("player.media.key.frame.backward")}
            onClick={() => onFrameStep(false)}
            disabled={!canStep}
          >
            <StepBack />
          </Button>
          <Button
            size="icon"
            className="size-6"
            hint={t("player.media.key.frame.forward")}
            onClick={() => onFrameStep(true)}
            disabled={!canStep}
          >
            <StepForward />
          </Button>
          <Button
            size="icon"
            className="size-6"
            title={nextSeekTitle}
            aria-label={t("player.media.controls.forward")}
            onClick={() => seekByStep(1)}
            disabled={live || timePos === duration}
          >
            <ChevronsRight />
          </Button>
        </section>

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
      </main>
    </div>
  );
}

export default ModernControls;
