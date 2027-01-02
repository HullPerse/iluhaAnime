import type { PointerEvent } from "react";

import { QUEUE_SCROLL_EDGE, QUEUE_SCROLL_STEP } from "@/config/torrent/queue.config";
import { QUEUE_ROW_HEIGHT } from "@/routes/components/torrent/rows/queue.rows";
import { canQueueDrop, sameQueueTarget } from "@/lib/torrent/torrent.queue.drag.utils";
import { queueApplyDrop, queuePointHit } from "@/lib/torrent/torrent.queue.utils";
import type { QueueDragHookOpts } from "@/types/torrent/queue/modal";
import type { QueueDragTarget } from "@/types/torrent/torrent.queue";
import type { QueueDragState, QueueHint } from "@/types/torrent/torrent.queue.drag";

export function useQueueDrag({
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
}: QueueDragHookOpts) {
  const beginDrag = (event: PointerEvent<HTMLSpanElement>, target: QueueDragTarget) => {
    if (event.button !== 0 || dragRef.current) return;
    const list = listRef.current;

    if (!list) return;
    event.preventDefault();
    event.stopPropagation();
    const listRect = list.getBoundingClientRect();
    const row = event.currentTarget.closest("[data-queue-index], [data-queue-folder]");
    const rowRect = row instanceof HTMLElement ? row.getBoundingClientRect() : null;
    const grabY = rowRect ? event.clientY - rowRect.top : QUEUE_ROW_HEIGHT / 2;
    const state: QueueDragState = {
      target,
      pointerId: event.pointerId,
      clientY: event.clientY,
      grabY,
      raf: 0,
      stop: () => undefined,
    };
    const pointerHit = (clientY: number): QueueHint | null => {
      const tree = treeRef.current;

      if (!tree) return null;
      const rect = list.getBoundingClientRect();

      if (clientY < rect.top || clientY > rect.bottom) return null;
      const hit = queuePointHit(
        display,
        clientY - tree.getBoundingClientRect().top,
        QUEUE_ROW_HEIGHT,
      );

      if (!hit || !canQueueDrop(activeRows, byIndex, target, hit.target, rowBlocks)) return null;

      return hit;
    };

    const update = () => {
      setGhost((prev) => (prev ? { ...prev, y: state.clientY - grabY } : prev));
      const next = pointerHit(state.clientY);
      setHint((prev) => {
        if (!prev || !next) return next;

        if (sameQueueTarget(prev.target, next.target) && prev.place === next.place) return prev;

        return next;
      });
    };

    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", stop);
      cancelAnimationFrame(state.raf);
      state.stop = () => undefined;

      if (dragRef.current === state) dragRef.current = null;
      setDrag(null);
      setGhost(null);
      setHint(null);
    };

    const onMove = (moveEvent: globalThis.PointerEvent) => {
      if (moveEvent.pointerId !== state.pointerId) return;
      state.clientY = moveEvent.clientY;
      update();
    };

    const onUp = (upEvent: globalThis.PointerEvent) => {
      if (upEvent.pointerId !== state.pointerId) return;
      state.clientY = upEvent.clientY;
      const hit = pointerHit(state.clientY);
      stop();

      if (hit) {
        applyRows(queueApplyDrop(activeRows, byIndex, target, hit.target, hit.place), target);
      }
    };

    const onKey = (keyEvent: globalThis.KeyboardEvent) => {
      if (keyEvent.key !== "Escape") return;
      keyEvent.preventDefault();
      stop();
    };

    const tick = () => {
      const rect = list.getBoundingClientRect();
      let delta = 0;

      if (state.clientY < rect.top + QUEUE_SCROLL_EDGE) delta = -QUEUE_SCROLL_STEP;
      else if (state.clientY > rect.bottom - QUEUE_SCROLL_EDGE) delta = QUEUE_SCROLL_STEP;

      if (delta !== 0) {
        list.scrollTop += delta;
        update();
      }

      state.raf = requestAnimationFrame(tick);
    };

    state.stop = stop;
    dragRef.current = state;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", stop);
    state.raf = requestAnimationFrame(tick);
    setDrag(target);
    setGhost({ x: listRect.left, y: event.clientY - grabY, width: listRect.width });
    setHint(null);
  };

  return { beginDrag };
}
