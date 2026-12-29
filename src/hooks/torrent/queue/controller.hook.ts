import type { KeyboardEvent } from "react";
import { useEffect } from "react";

import { useQueueActions } from "@/hooks/torrent/queue/actions.hook";
import { buildQueueRows, queueDir } from "@/lib/torrent/torrent.queue.utils";
import type { QueueModalBaseProps } from "@/types/torrent/queue/modal";

export function useQueueController({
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
  } = useQueueActions({ files, order, sequential, onApply, onClose });

  const handleFolderKeyDown = (event: KeyboardEvent<HTMLDivElement>, first: number) => {
    if (event.target !== event.currentTarget) return;

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const file = byIndex.get(first);

      if (file) toggleCollapsed(queueDir(file.name));

      return;
    }

    if (!event.altKey) return;

    if (event.key === "ArrowUp") {
      event.preventDefault();
      moveBlockStep(first, -1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      moveBlockStep(first, 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveBlockEdge(first, "start");
    } else if (event.key === "End") {
      event.preventDefault();
      moveBlockEdge(first, "end");
    }
  };

  const toggleIncluded = (index: number) => {
    if (byIndex.get(index)?.completed) return;
    setQueue((prev) => {
      const next = new Set(prev.included);

      if (next.has(index)) next.delete(index);
      else next.add(index);

      return { ...prev, included: next };
    });
  };

  const toggleCollapsed = (dir: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);

      if (next.has(dir)) next.delete(dir);
      else next.add(dir);

      return next;
    });
  };

  const reset = () => {
    setQueue((prev) => ({ ...prev, rows: buildQueueRows(files, [], fileOrder) }));
    setAnnouncement("");
  };

  useEffect(() => () => dragRef.current?.stop(), [dragRef]);

  return {
    t,
    listRef,
    treeRef,
    dragRef,
    scrollRef,
    included,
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
    byIndex,
    activeRows,
    rowBlocks,
    positions,
    display,
    remainingBytes,
    applyRows,
    moveFileStep,
    save,
    requestClose,
    handleFileKeyDown,
    handleFolderKeyDown,
    toggleIncluded,
    toggleCollapsed,
    reset,
  };
}
