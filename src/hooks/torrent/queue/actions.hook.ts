import { useQueueState } from "@/hooks/torrent/queue/state.hook";
import { useQueueSave } from "@/hooks/torrent/queue/save.hook";
import { announceFile, announceFolder } from "@/lib/torrent/queue/announce.utils";
import {
  queueBlocks,
  queueDir,
  queueDisplay,
  queueMoveBlockEdge,
  queueMoveBlockStep,
  queueMoveFileEdge,
  queueMoveFileStep,
  queuePositions,
} from "@/lib/torrent/torrent.queue.utils";
import type { QueueModalBaseProps } from "@/types/torrent/queue/modal";
import type { QueueDragTarget, QueueEdge } from "@/types/torrent/torrent.queue";

export function useQueueActions({
  files,
  order,
  sequential,
  onApply,
  onClose,
}: QueueModalBaseProps) {
  const {
    t,
    fileOrder,
    listRef,
    treeRef,
    dragRef,
    scrollRef,
    queue,
    setQueue,
    included,
    collapsed,
    setCollapsed,
    drag,
    setDrag,
    ghost,
    setGhost,
    hint,
    setHint,
    busy,
    setBusy,
    confirm,
    setConfirm,
    announcement,
    setAnnouncement,
    byIndex,
    activeRows,
    rowBlocks,
    positions,
    display,
    remainingBytes,
    dirty,
  } = useQueueState({ files, order });

  const applyRows = (next: number[], target: QueueDragTarget) => {
    if (next === activeRows) return;
    setQueue((prev) => ({ ...prev, rows: next }));

    if (target.kind === "file") {
      announceFile({ next, index: target.index, byIndex, included, setAnnouncement, t });
    } else {
      const file = byIndex.get(target.first);
      announceFolder({
        next,
        dir: file ? queueDir(file.name) : "",
        byIndex,
        included,
        setAnnouncement,
        t,
      });
    }

    const nextDisplay = queueDisplay(
      next,
      queueBlocks(next, byIndex),
      byIndex,
      queuePositions(next, included, byIndex),
      collapsed,
    );
    const at = nextDisplay.findIndex((item) =>
      target.kind === "file"
        ? item.kind === "file" && item.index === target.index
        : item.kind === "folder" && item.first === target.first,
    );

    if (at !== -1) scrollRef.current?.scrollToIndex(at, { align: "auto" });
  };

  const moveFileStep = (index: number, delta: -1 | 1) => {
    applyRows(queueMoveFileStep(activeRows, byIndex, index, delta), { kind: "file", index });
  };

  const moveFileEdge = (index: number, edge: QueueEdge) => {
    applyRows(queueMoveFileEdge(activeRows, byIndex, index, edge), { kind: "file", index });
  };

  const moveBlockStep = (first: number, delta: -1 | 1) => {
    applyRows(queueMoveBlockStep(activeRows, byIndex, first, delta), { kind: "folder", first });
  };

  const moveBlockEdge = (first: number, edge: QueueEdge) => {
    applyRows(queueMoveBlockEdge(activeRows, byIndex, first, edge), { kind: "folder", first });
  };

  const { save, requestClose, handleFileKeyDown } = useQueueSave({
    busy,
    activeRows,
    included,
    byIndex,
    queue,
    sequential,
    setBusy,
    onApply,
    onClose,
    setConfirm,
    dirty,
    moveFileStep,
    moveFileEdge,
  });

  return {
    t,
    fileOrder,
    listRef,
    treeRef,
    dragRef,
    scrollRef,
    setQueue,
    included,
    setCollapsed,
    drag,
    setDrag,
    ghost,
    setGhost,
    hint,
    setHint,
    busy,
    confirm,
    setConfirm,
    announcement,
    setAnnouncement,
    byIndex,
    activeRows,
    rowBlocks,
    positions,
    display,
    remainingBytes,
    applyRows,
    moveFileStep,
    moveBlockStep,
    moveBlockEdge,
    save,
    requestClose,
    handleFileKeyDown,
  };
}
