import type { KeyboardEvent, PointerEvent } from "react";
import type { QueueDragTarget, QueuePlace } from "@/types/torrent/torrent.queue";

export interface QueueFolderRowProps {
  dir: string;
  first: number;
  count: number;
  remainingBytes: number;
  collapsed: boolean;
  virtualStart: number;
  drop: QueuePlace | null;
  dragging: boolean;
  onToggleCollapsed: (dir: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>, first: number) => void;
  onGripPointerDown: (event: PointerEvent<HTMLSpanElement>, target: QueueDragTarget) => void;
}
