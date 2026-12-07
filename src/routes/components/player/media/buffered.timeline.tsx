import { clamp01 } from "@/lib/player/timeline.utils";
import type { BufferedSpan } from "@/types/player/timeline";

function BufferedTimeline({
  span,
  duration,
  expanded,
}: {
  span: BufferedSpan;
  duration: number;
  expanded: boolean;
}) {
  if (duration <= 0) return null;
  const start = Math.max(0, span.start);
  const end = Math.min(duration, span.end);

  if (end <= start) return null;
  const left = `${clamp01(start / duration) * 100}%`;
  const width = `${clamp01((end - start) / duration) * 100}%`;

  return (
    <>
      <div
        data-testid="timeline-buffered-track"
        className="bg-muted pointer-events-none absolute bottom-0 h-0.5 opacity-50"
        style={{ left, width }}
      />
      {expanded && (
        <div
          data-testid="timeline-buffered"
          className="bg-muted-trans pointer-events-none absolute inset-y-0"
          style={{ left, width }}
        />
      )}
    </>
  );
}

export default BufferedTimeline;
