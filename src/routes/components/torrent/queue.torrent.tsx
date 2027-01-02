import { useCallback } from "react";

import { useQueueController } from "@/hooks/torrent/queue/controller.hook";
import { useQueueDrag } from "@/hooks/torrent/queue/drag.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import { queueDragLabel } from "@/lib/torrent/torrent.queue.drag.utils";
import type { QueueModalBaseProps } from "@/types/torrent/queue/modal";
import QueueDialog from "@/routes/components/torrent/queue/dialog.torrent";

export function TorrentQueueModal({
  files,
  order,
  current,
  sequential,
  onApply,
  onClose,
}: QueueModalBaseProps & { current: number | null }) {
  const {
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
  } = useQueueController({ files, order, sequential, onApply, onClose });

  const { beginDrag } = useQueueDrag({
    listRef,
    treeRef,
    dragRef,
    display,
    activeRows,
    byIndex,
    rowBlocks,
    setDrag,
    setGhost,
    setHint,
    applyRows,
  });

  const dragLabel = queueDragLabel(drag, byIndex);

  const handleSetConfirm = useCallback<() => void>(() => setConfirm(false), [setConfirm]);
  const handleIgnore = useCallback<() => void>(() => ignore(save()), [save]);
  const handleClick = useCallback<() => void>(() => ignore(save()), [save]);

  return (
    <QueueDialog
      t={t}
      onClose={onClose}
      requestClose={requestClose}
      positions={positions}
      remainingBytes={remainingBytes}
      display={display}
      byIndex={byIndex}
      rowBlocks={rowBlocks}
      included={included}
      current={current}
      drag={drag}
      hint={hint}
      listRef={listRef}
      treeRef={treeRef}
      scrollRef={scrollRef}
      toggleIncluded={toggleIncluded}
      handleFileKeyDown={handleFileKeyDown}
      handleFolderKeyDown={handleFolderKeyDown}
      moveFileStep={moveFileStep}
      toggleCollapsed={toggleCollapsed}
      beginDrag={beginDrag}
      confirm={confirm}
      handleSetConfirm={handleSetConfirm}
      handleIgnore={handleIgnore}
      busy={busy}
      reset={reset}
      handleClick={handleClick}
      sequential={sequential}
      announcement={announcement}
      ghost={ghost}
      dragLabel={dragLabel}
    />
  );
}
