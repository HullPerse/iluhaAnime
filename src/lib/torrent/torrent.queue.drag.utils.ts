import { queueBlockOf, queueDir } from "@/lib/torrent/torrent.queue.utils";
import type { TorrentFileInfo } from "@/types/torrent/torrent";
import type { QueueBlock, QueueDragTarget, QueueRowEntry } from "@/types/torrent/torrent.queue";

export function sameQueueTarget(left: QueueDragTarget | null, right: QueueDragTarget): boolean {
  if (!left || left.kind !== right.kind) return false;

  if (left.kind === "file" && right.kind === "file") return left.index === right.index;

  if (left.kind === "folder" && right.kind === "folder") return left.first === right.first;

  return false;
}

function dragTargetBlock(
  rows: number[],
  byIndex: Map<number, TorrentFileInfo>,
  target: QueueDragTarget,
  rowBlocks: ReadonlyMap<number, QueueRowEntry> | undefined,
): QueueBlock | null {
  if (!rowBlocks) return queueBlockOf(rows, byIndex, target);
  const index = target.kind === "file" ? target.index : target.first;

  return rowBlocks.get(index)?.block ?? null;
}

export function canQueueDrop(
  rows: number[],
  byIndex: Map<number, TorrentFileInfo>,
  active: QueueDragTarget,
  over: QueueDragTarget,
  rowBlocks?: ReadonlyMap<number, QueueRowEntry>,
): boolean {
  if (active.kind === "file" && over.kind === "folder") return false;
  const from = dragTargetBlock(rows, byIndex, active, rowBlocks);
  const to = dragTargetBlock(rows, byIndex, over, rowBlocks);

  if (!from || !to) return false;

  return active.kind === "folder" ? from.start !== to.start : from.start === to.start;
}

export function queueDragLabel(
  drag: QueueDragTarget | null,
  byIndex: Map<number, TorrentFileInfo>,
): string {
  if (!drag) return "";

  if (drag.kind === "file") return byIndex.get(drag.index)?.name ?? "";

  return queueDir(byIndex.get(drag.first)?.name ?? "");
}
