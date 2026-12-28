import { useCallback, useEffect, useRef, useState } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { useCell, useDerived } from "@hullperse/hp_utils/react";
import { formatClock } from "@/lib/core/text/time.utils";
import {
  TOOLTIP_WIDTH,
  LIVE_SCRUB_INTERVAL,
  bufferedSpan,
  clamp01,
  chapterTitleAt,
  nearestChapterEdge,
} from "@/lib/player/timeline.utils";
import type { HoverInfo } from "@/types/player/timeline";
import { playbackAtoms, playbackIsLive, streamSession } from "@/store/player.store";
import type { MpvChapter } from "@/types/player/video.player";

import { Button } from "@/components/ui/button.component";
import BufferedTimeline from "@/routes/components/player/media/buffered.timeline";

function Timeline({
  duration,
  chapters,
  seekTarget,
  onScrub,
  onCommitSeek,
}: {
  duration: number;
  chapters: MpvChapter[];
  seekTarget: number | null;
  onScrub: (time: number) => void;
  onCommitSeek: (time: number) => void;
}) {
  const timePos = useCell(playbackAtoms.timePos);
  const live = useDerived(playbackIsLive);
  const path = useCell(playbackAtoms.path);
  const session = useCell(streamSession);
  const seekableRanges = useCell(playbackAtoms.seekableRanges);
  const cacheStart = useCell(playbackAtoms.cacheStart);
  const cacheEnd = useCell(playbackAtoms.cacheEnd);
  const cacheDuration = useCell(playbackAtoms.cacheDuration);
  const { t } = useI18n();
  const barRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{
    duration: number;
    rect: DOMRect;
    chapters: MpvChapter[];
    path: string;
    pointerId: number;
  } | null>(null);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [showRemaining, setShowRemaining] = useState<boolean>(false);

  const dragging = drag !== null && drag.path === path;
  const scale = dragging ? drag.duration : duration;
  const fallbackSpan = bufferedSpan(timePos, scale, cacheStart, cacheEnd, cacheDuration);
  const spans = session === null ? [] : (seekableRanges ?? (fallbackSpan ? [fallbackSpan] : []));
  const displayTime = dragging && scrubTime !== null ? scrubTime : (seekTarget ?? timePos);
  const progress = scale > 0 ? clamp01(displayTime / scale) * 100 : 0;
  const showBuffered = hover !== null || dragging;
  const hovering = hover !== null && !dragging;
  const showRemainingTime = showRemaining && scale > 0;
  const timeWidth = "20ch";
  const timeLabel = showRemainingTime
    ? `-${formatClock(Math.max(0, scale - displayTime))}`
    : `${formatClock(displayTime)} / ${formatClock(scale)}`;
  const toggleLabel = t("player.media.timeline.toggle");

  const timeFromClientX = useCallback<(clientX: number) => number>(
    (clientX: number): number => {
      const element = barRef.current;

      if (!element || duration <= 0) return 0;
      const rect = element.getBoundingClientRect();

      if (rect.width <= 0) return 0;

      return clamp01((clientX - rect.left) / rect.width) * duration;
    },
    [duration],
  );

  const describeHover = (clientX: number, time: number): void => {
    const element = barRef.current;

    if (!element) return;
    const rect = element.getBoundingClientRect();
    const half = TOOLTIP_WIDTH / 2;
    setHover({
      time,
      x: Math.max(half, Math.min(rect.width - half, clientX - rect.left)),
      chapter: chapterTitleAt(chapters, time, duration),
    });
  };

  useEffect(() => {
    if (!hovering) return;
    const clearHover = () => setHover(null);
    const onOutsideMove = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !barRef.current?.contains(event.target)) clearHover();
    };

    window.addEventListener("pointermove", onOutsideMove, true);
    window.addEventListener("blur", clearHover);
    document.addEventListener("visibilitychange", clearHover);

    return () => {
      window.removeEventListener("pointermove", onOutsideMove, true);
      window.removeEventListener("blur", clearHover);
      document.removeEventListener("visibilitychange", clearHover);
    };
  }, [hovering]);

  const { handleBarDown, handleBarMove } = useLogicPart1({
    drag,
    dragging,
    live,
    setDrag,
    setScrubTime,
    setHover,
    barRef,
    onScrub,
    onCommitSeek,
    duration,
    chapters,
    path,
    timeFromClientX,
    describeHover,
  });

  if (live) {
    return (
      <main className="flex flex-row items-center gap-1 p-1">
        <span
          className="windows95-text shrink-0 text-right whitespace-nowrap"
          style={{ width: timeWidth }}
        >
          {t("player.media.live")}
        </span>
        <progress
          aria-label={t("player.media.live")}
          max={100}
          value={100}
          className="windows95-border bg-secondary h-4 flex-1"
        />
      </main>
    );
  }

  return (
    <main className="flex flex-row items-center gap-1 p-1">
      <renderParts.part1
        toggleLabel={toggleLabel}
        timeWidth={timeWidth}
        showRemaining={showRemaining}
        setShowRemaining={setShowRemaining}
        timeLabel={timeLabel}
      />
      <renderParts.part2
        hover={hover}
        barRef={barRef}
        duration={duration}
        t={t}
        scale={scale}
        displayTime={displayTime}
        timeLabel={timeLabel}
        onCommitSeek={onCommitSeek}
        handleBarDown={handleBarDown}
        handleBarMove={handleBarMove}
        setHover={setHover}
        spans={spans}
        showBuffered={showBuffered}
        progress={progress}
        dragging={dragging}
        drag={drag}
        chapters={chapters}
      />
    </main>
  );
}

export default Timeline;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  toggleLabel,
  timeWidth,
  showRemaining,
  setShowRemaining,
  timeLabel,
}: {
  toggleLabel: string;
  timeWidth: "20ch";
  showRemaining: boolean;
  setShowRemaining: React.Dispatch<React.SetStateAction<boolean>>;
  timeLabel: string;
}) {
  return (
    <Button
      variant="bare"
      size="none"
      hint={toggleLabel}
      style={{ width: timeWidth }}
      className="windows95-text focus-visible:outline-text shrink-0 cursor-pointer bg-transparent text-right whitespace-nowrap tabular-nums focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
      aria-pressed={showRemaining}
      onClick={() => setShowRemaining((value) => !value)}
    >
      {timeLabel}
    </Button>
  );
}

function renderPart2({
  hover,
  barRef,
  duration,
  t,
  scale,
  displayTime,
  timeLabel,
  onCommitSeek,
  handleBarDown,
  handleBarMove,
  setHover,
  spans,
  showBuffered,
  progress,
  dragging,
  drag,
  chapters,
}: {
  hover: import("@/types/player/timeline").HoverInfo | null;
  barRef: React.RefObject<HTMLDivElement | null>;
  duration: number;
  t: ReturnType<typeof useI18n>["t"];
  scale: number;
  displayTime: number;
  timeLabel: string;
  onCommitSeek: (time: number) => void;
  handleBarDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  handleBarMove: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
  setHover: React.Dispatch<
    React.SetStateAction<import("@/types/player/timeline").HoverInfo | null>
  >;
  spans: import("@/types/player/timeline").BufferedSpan[];
  showBuffered: boolean;
  progress: number;
  dragging: boolean;
  drag: {
    duration: number;
    rect: DOMRect;
    chapters: import("@/types/player/video.player").MpvChapter[];
    path: string;
    pointerId: number;
  } | null;
  chapters: import("@/types/player/video.player").MpvChapter[];
}) {
  return (
    <div className="relative flex-1">
      {hover && (
        <div
          className="pointer-events-none absolute bottom-full z-(--z-dialog) mb-1 select-text"
          style={{ left: `${hover.x}px`, transform: "translateX(-50%)" }}
        >
          <div className="windows95-border bg-primary windows95-text text-text flex w-max max-w-56 min-w-32 flex-col items-center gap-px px-1.5 py-0.5">
            {hover.chapter && (
              <span
                className="text-text w-full truncate text-center text-xs font-bold whitespace-nowrap"
                title={hover.chapter}
              >
                {hover.chapter}
              </span>
            )}
            <span className="tabular-nums">{formatClock(hover.time)}</span>
          </div>
        </div>
      )}
      <div
        ref={barRef}
        role="slider"
        tabIndex={duration > 0 ? 0 : -1}
        aria-label={t("player.media.timeline.seek")}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, scale)}
        aria-valuenow={Math.max(0, Math.min(scale, displayTime))}
        aria-valuetext={timeLabel}
        aria-disabled={duration <= 0}
        onKeyDown={(event) => {
          if (duration <= 0) return;
          const delta: Record<string, number> = {
            ArrowLeft: -5,
            ArrowDown: -5,
            ArrowRight: 5,
            ArrowUp: 5,
            PageDown: -60,
            PageUp: 60,
          };
          const target =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? duration
                : delta[event.key] === undefined
                  ? undefined
                  : displayTime + delta[event.key];

          if (target === undefined) return;
          event.preventDefault();
          event.stopPropagation();
          onCommitSeek(Math.max(0, Math.min(duration, target)));
        }}
        className="windows95-border bg-field relative h-4 cursor-pointer touch-none"
        onPointerDown={handleBarDown}
        onMouseMove={handleBarMove}
        onMouseLeave={() => setHover(null)}
      >
        {spans.map((span) => (
          <BufferedTimeline key={span.start} span={span} duration={scale} expanded={showBuffered} />
        ))}
        <div className="bg-secondary absolute inset-y-0 left-0" style={{ width: `${progress}%` }} />
        {scale > 0 &&
          (dragging && drag ? drag.chapters : chapters).map((chapter, index) =>
            chapter.time <= 0 ? null : (
              <div
                key={`${chapter.time}-${index}`}
                className="bg-muted absolute top-0 bottom-0 w-0.5"
                style={{
                  left: `${clamp01(chapter.time / scale) * 100}%`,
                  transform: "translateX(-50%)",
                }}
              />
            ),
          )}
        <div
          className="windows95-active-border bg-primary pointer-events-none absolute top-0 bottom-0 w-2"
          style={{ left: `${progress}%`, transform: "translateX(-50%)" }}
        />
      </div>
    </div>
  );
}

function useLogicPart1({
  drag,
  dragging,
  live,
  setDrag,
  setScrubTime,
  setHover,
  barRef,
  onScrub,
  onCommitSeek,
  duration,
  chapters,
  path,
  timeFromClientX,
  describeHover,
}: {
  drag: {
    duration: number;
    rect: DOMRect;
    chapters: import("@/types/player/video.player").MpvChapter[];
    path: string;
    pointerId: number;
  } | null;
  dragging: boolean;
  live: boolean;
  setDrag: React.Dispatch<
    React.SetStateAction<{
      duration: number;
      rect: DOMRect;
      chapters: import("@/types/player/video.player").MpvChapter[];
      path: string;
      pointerId: number;
    } | null>
  >;
  setScrubTime: React.Dispatch<React.SetStateAction<number | null>>;
  setHover: React.Dispatch<
    React.SetStateAction<import("@/types/player/timeline").HoverInfo | null>
  >;
  barRef: React.RefObject<HTMLDivElement | null>;
  onScrub: (time: number) => void;
  onCommitSeek: (time: number) => void;
  duration: number;
  chapters: import("@/types/player/video.player").MpvChapter[];
  path: string;
  timeFromClientX: (clientX: number) => number;
  describeHover: (clientX: number, time: number) => void;
}) {
  useEffect(() => {
    if (!drag) return;

    if (!dragging || live) {
      setDrag(null);
      setScrubTime(null);
      setHover(null);

      return;
    }

    const { pointerId, rect } = drag;
    const bar = barRef.current;
    const resolveTime = (event: PointerEvent): number => {
      const time =
        rect.width > 0 ? clamp01((event.clientX - rect.left) / rect.width) * drag.duration : 0;

      return event.ctrlKey
        ? (nearestChapterEdge(drag.chapters, drag.duration, time) ?? time)
        : time;
    };

    let lastScrub = 0;
    let lastTime: number | undefined;
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId || playbackAtoms.path.get() !== drag.path) return;
      const time = resolveTime(event);
      setScrubTime(time);
      const bounds = bar?.getBoundingClientRect() ?? rect;
      const half = TOOLTIP_WIDTH / 2;
      const inside =
        event.clientX >= bounds.left &&
        event.clientX <= bounds.right &&
        event.clientY >= bounds.top &&
        event.clientY <= bounds.bottom;
      setHover(
        inside
          ? {
              time,
              x: Math.max(half, Math.min(bounds.width - half, event.clientX - bounds.left)),
              chapter: chapterTitleAt(drag.chapters, time, drag.duration),
            }
          : null,
      );
      const now = Date.now();

      const condition =
        now - lastScrub >= LIVE_SCRUB_INTERVAL &&
        (lastTime === undefined || Math.abs(time - lastTime) >= Math.min(0.5, drag.duration / 30));

      if (condition) {
        lastScrub = now;
        lastTime = time;
        onScrub(time);
      }
    };

    const cancel = () => {
      setDrag(null);
      setScrubTime(null);
      setHover(null);
    };

    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      cancel();

      if (playbackAtoms.path.get() === drag.path) onCommitSeek(resolveTime(event));
    };

    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === pointerId) cancel();
    };

    const previousSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    bar?.addEventListener("lostpointercapture", onCancel);
    window.addEventListener("blur", cancel);

    return () => {
      document.body.style.userSelect = previousSelect;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("blur", cancel);
      bar?.removeEventListener("lostpointercapture", onCancel);

      if (bar?.hasPointerCapture?.(pointerId)) bar.releasePointerCapture(pointerId);
    };
  }, [drag, dragging, live, onCommitSeek, onScrub, setHover, setDrag, barRef, setScrubTime]);

  const handleBarDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || duration <= 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrag({
      rect: event.currentTarget.getBoundingClientRect(),
      duration,
      chapters,
      path,
      pointerId: event.pointerId,
    });
    const rawTime = timeFromClientX(event.clientX);
    const time = event.ctrlKey
      ? (nearestChapterEdge(chapters, duration, rawTime) ?? rawTime)
      : rawTime;
    setScrubTime(time);
    describeHover(event.clientX, time);
  };

  const handleBarMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!dragging) describeHover(event.clientX, timeFromClientX(event.clientX));
  };

  return { handleBarDown, handleBarMove };
}
