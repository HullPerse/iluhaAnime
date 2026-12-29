import { useCell } from "@hullperse/hp_utils/react";
import { useMemo, useRef, useState } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import {
  buildQueueRows,
  queueBlocks,
  queueDisplay,
  queueIncludedOrder,
  queuePositions,
  queueRemainingBytes,
} from "@/lib/torrent/torrent.queue.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { QueueStateOptions, QueueStateSnapshot } from "@/types/torrent/queue/modal";
import type { TorrentFileInfo } from "@/types/torrent/torrent";
import type { QueueBlock, QueueDisplayItem, QueueDragTarget } from "@/types/torrent/torrent.queue";
import type {
  QueueDragState,
  QueueGhost,
  QueueHint,
  QueueScroll,
} from "@/types/torrent/torrent.queue.drag";

export function useQueueState({ files, order }: QueueStateOptions) {
  const { t } = useI18n();
  const fileOrder = useCell(settingsAtoms.fileOrder);
  const listRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<QueueDragState | null>(null);
  const scrollRef = useRef<QueueScroll | null>(null);
  const [queue, setQueue] = useState<QueueStateSnapshot>(() => {
    const snapshot = {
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
  const display = useMemo<QueueDisplayItem[]>(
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
