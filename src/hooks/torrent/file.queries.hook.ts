import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { createInterval } from "@hullperse/hp_utils/interval";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { torrentApi } from "@/api/torrent.api";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import type { TorrentFileInfo } from "@/types/torrent/torrent";

const EMPTY_STATUS = { pending: new Set<number>(), errors: {} };

function useFilesPolling(
  initialIdsKey: string,
  pollingIdsKey: string,
  intervalMs: number | false,
  lite: boolean,
) {
  const client = useQueryClient();
  const [status, setStatus] = useState<{
    pending: Set<number>;
    errors: Record<number, string>;
  }>(EMPTY_STATUS);
  const refresh = useRef<((ids: number[]) => void) | null>(null);

  useEffect(() => {
    setStatus(EMPTY_STATUS);

    if (intervalMs === false || !initialIdsKey) return;
    const active = new Set(initialIdsKey.split(",").map(Number));
    const periodic = pollingIdsKey ? pollingIdsKey.split(",").map(Number) : [];
    const waiting = new Set<number>();
    let disposed = false;
    let running = false;

    async function fetchBatch(ids: number[]): Promise<void> {
      setStatus((previous) => ({ ...previous, pending: new Set(ids) }));
      const [batch, error] = await attempt(torrentApi.runningTorrFilesBatch(ids, lite));

      if (disposed) return;
      const errors: Record<number, string> = {};

      if (error) {
        reportBackgroundError("torrent.files.batch", error);

        for (const id of ids) errors[id] = error.message;
      } else {
        for (const entry of batch) {
          if (entry.error !== null) errors[entry.id] = entry.error;
          else client.setQueryData(queryKeys.torrentFiles(entry.id, lite), entry.files ?? []);
        }
      }

      setStatus((previous) => {
        const nextErrors = { ...previous.errors };

        for (const id of ids) delete nextErrors[id];

        return { pending: new Set(waiting), errors: { ...nextErrors, ...errors } };
      });
    }

    async function drain(): Promise<void> {
      while (!disposed && waiting.size > 0) {
        const ids = [...waiting];
        waiting.clear();
        await fetchBatch(ids);
      }
    }

    function schedule(ids: Iterable<number>): void {
      if (disposed) return;

      for (const id of ids) waiting.add(id);

      if (running) return;
      running = true;
      void drain()
        .catch((error: unknown) => reportBackgroundError("torrent.files.poll", error))
        .finally(() => {
          running = false;

          if (!disposed && waiting.size > 0) schedule([]);
        });
    }

    schedule(active);
    refresh.current = schedule;
    const timer = periodic.length ? createInterval(() => schedule(periodic), intervalMs) : null;

    return () => {
      disposed = true;
      refresh.current = null;
      waiting.clear();
      timer?.cancel();
    };
  }, [client, initialIdsKey, pollingIdsKey, intervalMs, lite]);

  return { ...status, requestRefresh: (ids: number[]) => refresh.current?.(ids) };
}

export function useTorrentFilesMap(
  ids: number[],
  refetchMs: number | false = false,
  enabledIds?: ReadonlySet<number>,
  lite = false,
  pollIds?: ReadonlySet<number>,
) {
  const enabled = ids.filter((id) => enabledIds?.has(id) ?? true);
  const polling = pollIds ? ids.filter((id) => pollIds.has(id)) : enabled;
  const initial = pollIds ? ids : polling;
  const {
    pending,
    errors: pollingErrors,
    requestRefresh,
  } = useFilesPolling(initial.join(","), polling.join(","), refetchMs, lite);
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: queryKeys.torrentFiles(id, lite),
      queryFn: () => torrentApi.runningTorrentFiles(id),
      staleTime: 5000,
      enabled: refetchMs === false && (enabledIds?.has(id) ?? true),
      retry: false,
    })),
  });
  const files: Record<number, TorrentFileInfo[] | undefined> = {};
  const pendingIds = new Set<number>();
  const errors: Record<number, string> = {};

  ids.forEach((id, index) => {
    const result = results[index];
    files[id] = result?.data;

    if (result?.isFetching || pending.has(id)) pendingIds.add(id);
    const error = result?.error?.message ?? pollingErrors[id];

    if (error !== undefined) errors[id] = error;
  });

  return { files, pendingIds, errors, requestRefresh };
}
