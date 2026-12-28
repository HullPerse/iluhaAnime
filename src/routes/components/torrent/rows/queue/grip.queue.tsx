import type { CSSProperties } from "react";
import { GripVertical } from "lucide-react";
import type { PointerEvent } from "react";

const spanStyle: CSSProperties | undefined = { touchAction: "none" };

function QueueGrip({
  onPointerDown,
  title,
}: {
  onPointerDown: (event: PointerEvent<HTMLSpanElement>) => void;
  title: string;
}) {
  return (
    <span
      data-testid="torrent-queue-handle"
      aria-hidden="true"
      tabIndex={-1}
      className="text-hint shrink-0 cursor-grab active:cursor-grabbing"
      style={spanStyle}
      title={title}
      onPointerDown={onPointerDown}
    >
      <GripVertical className="size-3" />
    </span>
  );
}

export default QueueGrip;
