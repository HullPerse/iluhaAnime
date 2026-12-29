import { GripVertical } from "lucide-react";
import { createPortal } from "react-dom";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { QueueList } from "@/routes/components/torrent/queue/queue.list.torrent";
import type { QueueDialogProps } from "@/types/torrent/queue/modal";

function QueueDialog({
  t,
  onClose,
  requestClose,
  positions,
  remainingBytes,
  display,
  byIndex,
  rowBlocks,
  included,
  current,
  drag,
  hint,
  listRef,
  treeRef,
  scrollRef,
  toggleIncluded,
  handleFileKeyDown,
  handleFolderKeyDown,
  moveFileStep,
  toggleCollapsed,
  beginDrag,
  confirm,
  handleSetConfirm,
  handleIgnore,
  busy,
  reset,
  handleClick,
  sequential,
  announcement,
  ghost,
  dragLabel,
}: QueueDialogProps) {
  const portalRoot = typeof document === "undefined" ? null : document.body;

  return (
    <Modal
      header={t("torrent.queue.title")}
      onClose={onClose}
      canClose={requestClose}
      className="w-2xl"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <div className="windows95-text text-hint flex flex-wrap items-center gap-1">
          <span>
            {positions.size > 0
              ? t("torrent.queue.summary", {
                  count: positions.size,
                  size: formatBytes(remainingBytes),
                })
              : t("torrent.queue.summary.empty")}
          </span>
        </div>
        <QueueList
          display={display}
          byIndex={byIndex}
          rowBlocks={rowBlocks}
          positions={positions}
          included={included}
          current={current}
          drag={drag}
          hint={hint}
          listRef={listRef}
          treeRef={treeRef}
          scrollRef={scrollRef}
          onToggleIncluded={toggleIncluded}
          onFileKeyDown={handleFileKeyDown}
          onFolderKeyDown={handleFolderKeyDown}
          onMoveStep={moveFileStep}
          onToggleCollapsed={toggleCollapsed}
          onGripPointerDown={beginDrag}
        />
        {confirm && (
          <div
            className="windows95-active-border bg-primary flex flex-col gap-1 p-1"
            data-testid="torrent-queue-confirm"
          >
            <span className="windows95-text">{t("torrent.queue.confirm")}</span>
            <div className="flex flex-wrap justify-end gap-1">
              <Button variant="secondary" onClick={handleSetConfirm}>
                {t("common.cancel")}
              </Button>
              <Button variant="secondary" onClick={onClose}>
                {t("torrent.queue.discard")}
              </Button>
              <Button onClick={handleIgnore} loading={busy}>
                {t("torrent.queue.save")}
              </Button>
            </div>
          </div>
        )}
        <div className="bg-primary sticky bottom-0 flex flex-wrap items-center justify-between gap-1 pt-1">
          <Button variant="secondary" onClick={reset} disabled={busy}>
            {t("torrent.queue.reset")}
          </Button>
          <div className="flex gap-1">
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button onClick={handleClick} loading={busy} disabled={positions.size === 0}>
              {sequential ? t("torrent.queue.save") : t("torrent.queue.save.enable")}
            </Button>
          </div>
        </div>
        <span aria-live="polite" className="sr-only">
          {announcement}
        </span>
        {drag && ghost && portalRoot
          ? createPortal(
              <div
                className="windows95-active-border bg-primary windows95-text pointer-events-none fixed z-(--z-max) flex h-5 max-w-sm items-center gap-1 px-1"
                style={{
                  left: ghost.x,
                  top: ghost.y,
                  width: ghost.width > 0 ? ghost.width : undefined,
                }}
              >
                <GripVertical className="size-3 shrink-0" />
                <span className="truncate">{dragLabel}</span>
              </div>,
              portalRoot,
            )
          : null}
      </div>
    </Modal>
  );
}

export default QueueDialog;
