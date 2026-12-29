import { useCallback, useEffect, useRef } from "react";

import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useTorrentBulkDialogs } from "@/hooks/torrent/bulk.hook";
import { isTextEntryTarget } from "@/lib/core/hotkeys/filter.hotkeys.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { moveTorrentOrder } from "@/store/cache.store";
import type { TorrentBulkKind, TorrentBulkPayload } from "@/types/torrent/bulk";
import type { TorrentInfo } from "@/types/torrent/torrent";

export function useTorrentBulkActions({
  selectedTorrents,
  runBulk,
  bulkBusy,
  problemTorrents,
  filteredTorrents,
}: {
  selectedTorrents: TorrentInfo[];
  runBulk: (
    kind: TorrentBulkKind,
    targets: TorrentInfo[],
    deleteFiles?: boolean,
    payload?: TorrentBulkPayload,
  ) => Promise<void>;
  bulkBusy: boolean;
  problemTorrents: TorrentInfo[];
  filteredTorrents: TorrentInfo[];
}) {
  const {
    removeTargets,
    requestRemove,
    confirmRemove,
    closeRemove,
    trackersOpen,
    openTrackers,
    closeTrackers,
    applyTrackers,
    limitsOpen,
    openLimits,
    closeLimits,
    applyLimits,
  } = useTorrentBulkDialogs(selectedTorrents, runBulk);
  useResolvedHotkeys<"torrent-pause-resume" | "torrent-recheck-errors">(
    [
      {
        id: "torrent-pause-resume",
        chord: "KeyP",
        repeat: "once",
        keybindId: "torrent.pause.resume",
      },
      {
        id: "torrent-recheck-errors",
        chord: "KeyC",
        repeat: "once",
        keybindId: "torrent.recheck.errors",
      },
    ],
    {
      ignore: (event) => isTextEntryTarget(event.target),
      onAction: (id) => {
        if (bulkBusy) return;

        if (id === "torrent-recheck-errors") {
          if (problemTorrents.length > 0) ignore(runBulk("recheck", problemTorrents));

          return;
        }

        if (selectedTorrents.length === 0) return;
        const paused = selectedTorrents.filter((torrent) => torrent.state === "paused");

        if (paused.length > 0) ignore(runBulk("resume", paused));
        else ignore(runBulk("pause", selectedTorrents));
      },
    },
  );
  const filteredTorrentsRef = useRef<TorrentInfo[]>(filteredTorrents);
  useEffect(() => {
    filteredTorrentsRef.current = filteredTorrents;
  }, [filteredTorrents]);
  const handleMoveQueueItem = useCallback<(id: number, delta: -1 | 1) => void>(
    (id: number, delta: -1 | 1) => {
      const list = filteredTorrentsRef.current;
      const index = list.findIndex((t) => t.id === id);
      const neighbor = index === -1 ? undefined : list[index + delta];

      if (!neighbor) return;
      moveTorrentOrder(id, neighbor.id);
    },
    [],
  );

  return {
    removeTargets,
    requestRemove,
    confirmRemove,
    closeRemove,
    trackersOpen,
    openTrackers,
    closeTrackers,
    applyTrackers,
    limitsOpen,
    openLimits,
    closeLimits,
    applyLimits,
    handleMoveQueueItem,
  };
}
