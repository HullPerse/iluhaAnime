import type { KeyboardEvent, PointerEvent } from "react";
import type { QueueDragTarget, QueuePlace } from "@/types/torrent/torrent.queue";
import type { TorrentFileInfo } from "@/types/torrent/torrent";

export interface QueueFileRowProps {
  file: TorrentFileInfo;
  virtualStart: number;
  position: number | undefined;
  included: boolean;
  current: boolean;
  drop: QueuePlace | null;
  dragging: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onToggleIncluded: (index: number) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>, index: number) => void;
  onMoveStep: (index: number, delta: -1 | 1) => void;
  onGripPointerDown: (event: PointerEvent<HTMLSpanElement>, target: QueueDragTarget) => void;
}
