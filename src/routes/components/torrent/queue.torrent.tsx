import { GripVertical } from "lucide-react";
import type { KeyboardEvent, PointerEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { QUEUE_SCROLL_EDGE, QUEUE_SCROLL_STEP } from "@/config/torrent/queue.config";
import { useI18n } from "@/hooks/i18n.hook";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { ignore } from "@/lib/core/shared/promise.utils";
import { useCell } from "@hullperse/hp_utils/react";
import {
  buildQueueRows,
  queueApplyDrop,
  queueBlocks,
  queueDir,
  queueDisplay,
  queueFileName,
  queueIncludedOrder,
  queueMoveBlockEdge,
  queueMoveBlockStep,
  queueMoveFileEdge,
  queueMoveFileStep,
  queuePayload,
  queuePointHit,
  queuePositions,
  queueRemainingBytes,
} from "@/lib/torrent/torrent.queue.utils";
import {
  canQueueDrop,
  queueDragLabel,
  sameQueueTarget,
} from "@/lib/torrent/torrent.queue.drag.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { TorrentFileInfo, TorrentQueueApply } from "@/types/torrent/torrent";
import type { QueueBlock, QueueDragTarget, QueueEdge } from "@/types/torrent/torrent.queue";
import type {
  QueueDragState,
  QueueGhost,
  QueueHint,
  QueueScroll,
  QueueSnapshot,
} from "@/types/torrent/torrent.queue.drag";

import { QueueList } from "@/routes/components/torrent/queue/queue.list.torrent";
import { QUEUE_ROW_HEIGHT } from "@/routes/components/torrent/rows/queue.rows";

export function TorrentQueueModal({
  files,
  order,
  current,
  sequential,
  onApply,
  onClose,
}: {
  files: TorrentFileInfo[];
  order: number[];
  current: number | null;
  sequential: boolean;
  onApply: (payload: TorrentQueueApply) => Promise<boolean>;
  onClose: () => void;
}) {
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
  } = useLogicPart4({ files, order, sequential, onApply, onClose });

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

      if (!hit || !canQueueDrop(activeRows, byIndex, target, hit.target)) return null;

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

  const dragLabel = queueDragLabel(drag, byIndex);

  const handleSetConfirm = useCallback<() => void>(() => setConfirm(false), [setConfirm]);
  const handleIgnore = useCallback<() => void>(() => ignore(save()), [save]);
  const handleClick = useCallback<() => void>(() => ignore(save()), [save]);

  return (
    <renderParts.part1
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

const renderParts = { part1: renderPart1 };
function useLogicPart1({
  files,
  order,
}: {
  files: import("@/types/torrent/torrent").TorrentFileInfo[];
  order: number[];
}) {
  const { t } = useI18n();
  const fileOrder = useCell(settingsAtoms.fileOrder);
  const listRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<QueueDragState | null>(null);
  const scrollRef = useRef<QueueScroll | null>(null);
  const [queue, setQueue] = useState<QueueSnapshot & { baseline: QueueSnapshot }>(() => {
    const snapshot: QueueSnapshot = {
      rows: buildQueueRows(files, order, fileOrder),
      included: new Set(
        files.filter((file) => file.selected && !file.completed).map((file) => file.index),
      ),
    };

    return { ...snapshot, baseline: snapshot };
  });
  const rows = queue.rows;
  const included = queue.included;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<QueueDragTarget | null>(null);
  const [ghost, setGhost] = useState<QueueGhost | null>(null);
  const [hint, setHint] = useState<QueueHint | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [confirm, setConfirm] = useState<boolean>(false);
  const [announcement, setAnnouncement] = useState<string>("");

  const byIndex = useMemo<Map<number, TorrentFileInfo>>(
    () => new Map(files.map((file) => [file.index, file])),
    [files],
  );
  const activeRows = useMemo<number[]>(
    () => rows.filter((index) => byIndex.has(index)),
    [rows, byIndex],
  );
  const blocks = useMemo<QueueBlock[]>(
    () => queueBlocks(activeRows, byIndex),
    [activeRows, byIndex],
  );
  const rowBlocks = useMemo<Map<number, { block: QueueBlock; at: number }>>(() => {
    const map = new Map<number, { block: QueueBlock; at: number }>();

    for (const block of blocks) {
      for (let at = block.start; at <= block.end; at++) {
        const index = activeRows[at];

        if (index !== undefined) map.set(index, { block, at });
      }
    }

    return map;
  }, [blocks, activeRows]);
  const positions = useMemo<Map<number, number>>(
    () => queuePositions(activeRows, included, byIndex),
    [activeRows, included, byIndex],
  );
  const display = useMemo<import("@/types/torrent/torrent.queue").QueueDisplayItem[]>(
    () => queueDisplay(activeRows, blocks, byIndex, positions, collapsed),
    [activeRows, blocks, byIndex, positions, collapsed],
  );
  const remainingBytes = useMemo<number>(
    () => queueRemainingBytes(positions, byIndex),
    [positions, byIndex],
  );
  const dirty = useMemo<boolean>(() => {
    const now = queueIncludedOrder(activeRows, included);
    const then = queueIncludedOrder(queue.baseline.rows, queue.baseline.included);

    return now.length !== then.length || now.some((index, at) => index !== then[at]);
  }, [activeRows, included, queue.baseline]);

  return {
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
  };
}

function useLogicPart2({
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
}: {
  busy: boolean;
  activeRows: number[];
  included: Set<number>;
  byIndex: Map<number, import("@/types/torrent/torrent").TorrentFileInfo>;
  queue: import("@/types/torrent/torrent.queue.drag").QueueSnapshot & {
    baseline: import("@/types/torrent/torrent.queue.drag").QueueSnapshot;
  };
  sequential: boolean;
  setBusy: React.Dispatch<React.SetStateAction<boolean>>;
  onApply: (payload: import("@/types/torrent/torrent").TorrentQueueApply) => Promise<boolean>;
  onClose: () => void;
  setConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  dirty: boolean;
  moveFileStep: (index: number, delta: -1 | 1) => void;
  moveFileEdge: (index: number, edge: import("@/types/torrent/torrent.queue").QueueEdge) => void;
}) {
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

function useLogicPart3({
  files,
  order,
  sequential,
  onApply,
  onClose,
}: {
  files: import("@/types/torrent/torrent").TorrentFileInfo[];
  order: number[];
  sequential: boolean;
  onApply: (payload: import("@/types/torrent/torrent").TorrentQueueApply) => Promise<boolean>;
  onClose: () => void;
}) {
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
  } = useLogicPart1({ files, order });

  const announceFile = (next: number[], index: number) => {
    const file = byIndex.get(index);

    if (!file) return;
    const nextPositions = queuePositions(next, included, byIndex);
    setAnnouncement(
      t("torrent.queue.moved", {
        name: queueFileName(file.name),
        position: nextPositions.get(index) ?? "-",
        total: nextPositions.size,
      }),
    );
  };

  const announceFolder = (next: number[], dir: string) => {
    const nextBlocks = queueBlocks(next, byIndex);
    const nextPositions = queuePositions(next, included, byIndex);
    const block = nextBlocks.find((entry) => entry.dir === dir);
    setAnnouncement(
      t("torrent.queue.moved.folder", {
        name: dir || t("torrent.queue.folder.root"),
        position: (block && nextPositions.get(block.first)) ?? "-",
        total: nextPositions.size,
      }),
    );
  };

  const applyRows = (next: number[], target: QueueDragTarget) => {
    if (next === activeRows) return;
    setQueue((prev) => ({ ...prev, rows: next }));

    if (target.kind === "file") {
      announceFile(next, target.index);
    } else {
      const file = byIndex.get(target.first);
      announceFolder(next, file ? queueDir(file.name) : "");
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

  const { save, requestClose, handleFileKeyDown } = useLogicPart2({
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

function useLogicPart4({
  files,
  order,
  sequential,
  onApply,
  onClose,
}: {
  files: import("@/types/torrent/torrent").TorrentFileInfo[];
  order: number[];
  sequential: boolean;
  onApply: (payload: import("@/types/torrent/torrent").TorrentQueueApply) => Promise<boolean>;
  onClose: () => void;
}) {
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
  } = useLogicPart3({ files, order, sequential, onApply, onClose });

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

function renderPart1({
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
}: {
  t: ReturnType<typeof useI18n>["t"];
  onClose: () => void;
  requestClose: () => boolean;
  positions: Map<number, number>;
  remainingBytes: number;
  display: import("@/types/torrent/torrent.queue").QueueDisplayItem[];
  byIndex: Map<number, import("@/types/torrent/torrent").TorrentFileInfo>;
  rowBlocks: Map<number, { block: import("@/types/torrent/torrent.queue").QueueBlock; at: number }>;
  included: Set<number>;
  current: number | null;
  drag: import("@/types/torrent/torrent.queue").QueueDragTarget | null;
  hint: import("@/types/torrent/torrent.queue.drag").QueueHint | null;
  listRef: React.RefObject<HTMLDivElement | null>;
  treeRef: React.RefObject<HTMLDivElement | null>;
  scrollRef: React.RefObject<import("@/types/torrent/torrent.queue.drag").QueueScroll | null>;
  toggleIncluded: (index: number) => void;
  handleFileKeyDown: (event: React.KeyboardEvent<HTMLDivElement>, index: number) => void;
  handleFolderKeyDown: (event: React.KeyboardEvent<HTMLDivElement>, first: number) => void;
  moveFileStep: (index: number, delta: -1 | 1) => void;
  toggleCollapsed: (dir: string) => void;
  beginDrag: (
    event: React.PointerEvent<HTMLSpanElement>,
    target: import("@/types/torrent/torrent.queue").QueueDragTarget,
  ) => void;
  confirm: boolean;
  handleSetConfirm: () => void;
  handleIgnore: () => void;
  busy: boolean;
  reset: () => void;
  handleClick: () => void;
  sequential: boolean;
  announcement: string;
  ghost: import("@/types/torrent/torrent.queue.drag").QueueGhost | null;
  dragLabel: string;
}) {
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
