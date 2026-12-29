import type { KeyboardEvent } from "react";
import { useCallback } from "react";

import { ignore } from "@/lib/core/shared/promise.utils";
import { queuePayload } from "@/lib/torrent/torrent.queue.utils";
import type { QueueSaveOptions } from "@/types/torrent/queue/modal";

export function useQueueSave({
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
}: QueueSaveOptions) {
  const save = useCallback<() => Promise<void>>(async () => {
    if (busy) return;
    const payload = queuePayload(
      activeRows,
      included,
      byIndex,
      queue.baseline.included,
      !sequential,
    );

    if (payload.order.length === 0) return;
    setBusy(true);
    await (async () => {
      const applied = await onApply(payload);

      if (applied) {
        onClose();

        return;
      }

      setConfirm(false);
    })().finally(() => {
      setBusy(false);
    });
  }, [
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
  ]);

  const requestClose = () => {
    if (busy) return false;

    if (!dirty) return true;
    setConfirm(true);

    return false;
  };

  const handleFileKeyDown = (event: KeyboardEvent<HTMLDivElement>, index: number) => {
    if (event.target !== event.currentTarget) return;

    if (event.key === "Enter" && !event.altKey) {
      event.preventDefault();

      if (!busy) ignore(save());

      return;
    }

    if (!event.altKey) return;

    if (event.key === "ArrowUp") {
      event.preventDefault();
      moveFileStep(index, -1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      moveFileStep(index, 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveFileEdge(index, "start");
    } else if (event.key === "End") {
      event.preventDefault();
      moveFileEdge(index, "end");
    }
  };

  return { save, requestClose, handleFileKeyDown };
}
