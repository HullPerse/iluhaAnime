import { useCallback, useEffect, useMemo, useRef } from "react";

import { useOptimisticSave } from "@/hooks/optimistic.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { OptimisticControllerPool } from "@hullperse/hp_utils/optimistic";
import type { OptimisticMutationCache } from "@hullperse/hp_utils/optimistic";
import { readPlaylistEntries } from "@/lib/player/playback.utils";
import { applyPlaylistChange } from "@/lib/player/playlist.optimistic.utils";
import type { OptimisticMutationOptions } from "@/types/core/optimistic";
import type { PlaylistEntry } from "@/types/player/playback";
import type { PlaylistChange, PlaylistState } from "@/types/player/playlist";
import type { RefObject } from "react";

const playlistPool = new OptimisticControllerPool<PlaylistState, PlaylistChange>();
let playlistChangeId = 0;

export function usePlaylistOptimistic({
  entriesRef,
  applyEntries,
  onRemove,
  onMove,
}: {
  entriesRef: RefObject<PlaylistEntry[]>;
  applyEntries: (next: PlaylistEntry[]) => void;
  onRemove: (index: number) => Promise<void>;
  onMove: (from: number, to: number) => Promise<void>;
}) {
  const snapshotRef = useRef<PlaylistState | null>(null);
  const options = useMemo<OptimisticMutationOptions<PlaylistState, PlaylistChange>>(() => {
    const cache: OptimisticMutationCache<PlaylistState> = {
      read: () => {
        const state = { entries: entriesRef.current };

        snapshotRef.current = state;

        return state;
      },
      cancel: () => {},
      write: (state) => applyEntries(state.entries),
      invalidate: () => {},
    };

    return {
      queryKey: ["player-playlist"],
      wait: 0,
      isCurrent: () => true,
      key: (change) => String(change.id),
      apply: applyPlaylistChange,
      shouldSend: () => true,
      save: async (change) => {
        const base = snapshotRef.current ?? { entries: entriesRef.current };
        const [actionError] = await attempt(
          change.kind === "remove" ? onRemove(change.index) : onMove(change.from, change.to),
        );

        if (actionError) throw actionError;
        if (change.kind === "remove") {
          const next = applyPlaylistChange(base, change);

          snapshotRef.current = next;

          return next;
        }
        const [fresh] = await attempt(readPlaylistEntries());
        const next = fresh ? { entries: fresh } : applyPlaylistChange(base, change);

        snapshotRef.current = next;

        return next;
      },
      cache,
    };
  }, [applyEntries, entriesRef, onMove, onRemove]);
  const { pendingKeys, change, waitForIdle } = useOptimisticSave<PlaylistState, PlaylistChange>(
    options,
    playlistPool,
  );

  useEffect(() => {
    if (pendingKeys.size === 0) snapshotRef.current = null;
  }, [pendingKeys]);

  const handleRemove = useCallback<(index: number) => Promise<void>>(
    (index: number) => {
      playlistChangeId += 1;
      change({ id: playlistChangeId, kind: "remove", index });

      return waitForIdle();
    },
    [change, waitForIdle],
  );

  const handleMove = useCallback<(from: number, to: number) => Promise<void>>(
    (from: number, to: number) => {
      playlistChangeId += 1;
      change({ id: playlistChangeId, kind: "move", from, to });

      return waitForIdle();
    },
    [change, waitForIdle],
  );

  return { handleRemove, handleMove };
}
