import { ChevronsLeft, ChevronsRight, Pause, Play, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import NeighborFileButton from "@/routes/components/player/media/neighbor.player";
import type { StreamOpen } from "@/types/player/video.player";

function PlayControls({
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
  streaming: StreamOpen | null;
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

export default PlayControls;
