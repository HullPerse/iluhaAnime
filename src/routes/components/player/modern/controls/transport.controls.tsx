import { ChevronsLeft, ChevronsRight, Pause, Play, StepBack, StepForward } from "lucide-react";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import NeighborFileButton from "@/routes/components/player/media/neighbor.player";

function ModernTransport({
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

export default ModernTransport;
