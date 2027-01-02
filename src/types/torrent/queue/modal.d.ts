import type {
  Dispatch,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
  SetStateAction,
} from "react";

import type { useI18n } from "@/hooks/i18n.hook";
import type { TorrentFileInfo, TorrentQueueApply } from "@/types/torrent/torrent";
import type {
  QueueDisplayItem,
  QueueDragTarget,
  QueueEdge,
  QueueRowEntry,
} from "@/types/torrent/torrent.queue";
import type {
  QueueDragState,
  QueueGhost,
  QueueHint,
  QueueScroll,
  QueueSnapshot,
} from "@/types/torrent/torrent.queue.drag";

export interface QueueModalBaseProps {
  files: TorrentFileInfo[];
  order: number[];
  sequential: boolean;
  onApply: (payload: TorrentQueueApply) => Promise<boolean>;
  onClose: () => void;
}

export interface QueueStateOptions {
  files: TorrentFileInfo[];
  order: number[];
}

export interface QueueStateSnapshot extends QueueSnapshot {
  baseline: QueueSnapshot;
}

export interface QueueSaveOptions {
  busy: boolean;
  activeRows: number[];
  included: Set<number>;
  byIndex: Map<number, TorrentFileInfo>;
  queue: QueueStateSnapshot;
  sequential: boolean;
  setBusy: Dispatch<SetStateAction<boolean>>;
  onApply: (payload: TorrentQueueApply) => Promise<boolean>;
  onClose: () => void;
  setConfirm: Dispatch<SetStateAction<boolean>>;
  dirty: boolean;
  moveFileStep: (index: number, delta: -1 | 1) => void;
  moveFileEdge: (index: number, edge: QueueEdge) => void;
}

export interface FileAnnounceOptions {
  next: number[];
  index: number;
  byIndex: Map<number, TorrentFileInfo>;
  included: Set<number>;
  setAnnouncement: Dispatch<SetStateAction<string>>;
  t: ReturnType<typeof useI18n>["t"];
}

export interface FolderAnnounceOptions {
  next: number[];
  dir: string;
  byIndex: Map<number, TorrentFileInfo>;
  included: Set<number>;
  setAnnouncement: Dispatch<SetStateAction<string>>;
  t: ReturnType<typeof useI18n>["t"];
}

export interface QueueDragHookOpts {
  listRef: RefObject<HTMLDivElement | null>;
  treeRef: RefObject<HTMLDivElement | null>;
  dragRef: RefObject<QueueDragState | null>;
  display: QueueDisplayItem[];
  activeRows: number[];
  byIndex: Map<number, TorrentFileInfo>;
  rowBlocks: Map<number, QueueRowEntry>;
  setDrag: Dispatch<SetStateAction<QueueDragTarget | null>>;
  setGhost: Dispatch<SetStateAction<QueueGhost | null>>;
  setHint: Dispatch<SetStateAction<QueueHint | null>>;
  applyRows: (next: number[], target: QueueDragTarget) => void;
}

export interface QueueDialogProps {
  t: ReturnType<typeof useI18n>["t"];
  onClose: () => void;
  requestClose: () => boolean;
  positions: Map<number, number>;
  remainingBytes: number;
  display: QueueDisplayItem[];
  byIndex: Map<number, TorrentFileInfo>;
  rowBlocks: Map<number, QueueRowEntry>;
  included: Set<number>;
  current: number | null;
  drag: QueueDragTarget | null;
  hint: QueueHint | null;
  listRef: RefObject<HTMLDivElement | null>;
  treeRef: RefObject<HTMLDivElement | null>;
  scrollRef: RefObject<QueueScroll | null>;
  toggleIncluded: (index: number) => void;
  handleFileKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>, index: number) => void;
  handleFolderKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>, first: number) => void;
  moveFileStep: (index: number, delta: -1 | 1) => void;
  toggleCollapsed: (dir: string) => void;
  beginDrag: (event: ReactPointerEvent<HTMLSpanElement>, target: QueueDragTarget) => void;
  confirm: boolean;
  handleSetConfirm: () => void;
  handleIgnore: () => void;
  busy: boolean;
  reset: () => void;
  handleClick: () => void;
  sequential: boolean;
  announcement: string;
  ghost: QueueGhost | null;
  dragLabel: string;
}
