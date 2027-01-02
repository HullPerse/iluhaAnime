import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { createInterval } from "@hullperse/hp_utils/interval";
import { ignore } from "@/lib/core/shared/promise.utils";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { torrentApi } from "@/api/torrent.api";
import { TORRENT_FILES_POLL_MS } from "@/config/torrent/torrents.config";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { mergeLiteTorrentFiles, sameTorrentFiles } from "@/lib/torrent/file.merge.utils";
import type { FilesStatus, TorrentFilesBatchFn } from "@/types/torrent/file";
import type { TorrentFileInfo } from "@/types/torrent/torrent";

const EMPTY_PENDING = new Set<number>();
const EMPTY_ERRORS: Record<number, string> = {};
const EMPTY_STATUS: FilesStatus = { pending: EMPTY_PENDING, errors: EMPTY_ERRORS };

function sameSet(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;

  for (const value of a) {
    if (!b.has(value)) return false;
  }

  return true;
}

function sameErrors(a: Record<number, string>, b: Record<number, string>): boolean {
  if (a === b) return true;
  const keys = Object.keys(a);

  if (keys.length !== Object.keys(b).length) return false;

  for (const key of keys) {
    if (a[Number(key)] !== b[Number(key)]) return false;
  }

  return true;
}

function mergeErrors(
  previous: Record<number, string>,
  ids: readonly number[],
  fresh: Record<number, string>,
): Record<number, string> {
  let changed = false;
  const next: Record<number, string> = { ...previous };

  for (const id of ids) {
    if (next[id] !== undefined) {
      delete next[id];
      changed = true;
    }
  }

  for (const [key, value] of Object.entries(fresh)) {
    const id = Number(key);

    if (next[id] !== value) {
      next[id] = value;
      changed = true;
    }
  }

  return changed ? next : previous;
}

function parseIds(key: string): number[] {
  return key.length === 0 ? [] : key.split(",").map(Number);
}

function useFilesPolling({
  initialIdsKey,
  pollingIdsKey,
  intervalMs,
  lite,
  immediate,
  trackPending,
  processBatch,
}: {
  initialIdsKey: string;
  pollingIdsKey: string;
  intervalMs: number | false;
  lite: boolean;
  immediate: boolean;
  trackPending: boolean;
  processBatch: TorrentFilesBatchFn;
}) {
  const [status, setStatus] = useState<FilesStatus>(EMPTY_STATUS);
  const refresh = useRef<((ids: readonly number[]) => void) | null>(null);
  const processRef = useRef<TorrentFilesBatchFn>(processBatch);

  useEffect(() => {
    processRef.current = processBatch;
  });

  useEffect(() => {
    if (intervalMs === false) return;
    const active = parseIds(initialIdsKey);
    const periodic = parseIds(pollingIdsKey);

    if (active.length === 0 && periodic.length === 0) return;
    let disposed = false;
    let running = false;
    const waiting = new Set<number>();

    setStatus((previous) =>
      previous.pending.size === 0 && Object.keys(previous.errors).length === 0
        ? previous
        : EMPTY_STATUS,
    );

    const runBatch = (ids: readonly number[]): Promise<void> => {
      if (trackPending) {
        const pendingIds = new Set(ids);
        setStatus((previous) =>
          sameSet(previous.pending, pendingIds)
            ? previous
            : { pending: pendingIds, errors: previous.errors },
        );
      }

      return attempt(torrentApi.runningTorrFilesBatch(ids, lite)).then(([batch, error]) => {
        if (disposed) return;
        if (error) reportBackgroundError("torrent.files.batch", error);
        const batchErrors = processRef.current(ids, batch ?? [], error ?? null);

        if (disposed) return;
        setStatus((previous) => {
          const errors = mergeErrors(previous.errors, ids, batchErrors);
          const nextPending = trackPending
            ? waiting.size === 0
              ? EMPTY_PENDING
              : new Set(waiting)
            : EMPTY_PENDING;
          const pendingSame = sameSet(previous.pending, nextPending);
          const errorsSame = sameErrors(previous.errors, errors);

          if (pendingSame && errorsSame) return previous;

          return {
            pending: pendingSame ? previous.pending : nextPending,
            errors: errorsSame ? previous.errors : errors,
          };
        });
      });
    };

    const drain = (): Promise<void> => {
      if (disposed || waiting.size === 0) return Promise.resolve();
      const ids = [...waiting];

      waiting.clear();

      return runBatch(ids).then(() => {
        if (!disposed && waiting.size > 0) return drain();
      });
    };

    const schedule = (ids: readonly number[]) => {
      if (disposed) return;
      for (const id of ids) waiting.add(id);
      if (running) return;
      running = true;
      drain()
        .catch((error: unknown) => reportBackgroundError("torrent.files.poll", error))
        .finally(() => {
          running = false;
          if (!disposed && waiting.size > 0) schedule([]);
        });
    };

    refresh.current = schedule;
    if (immediate) schedule(active);
    const timer =
      periodic.length > 0
        ? createInterval(() => {
            if (typeof document !== "undefined" && document.hidden) return;
            schedule(periodic);
          }, intervalMs)
        : undefined;

    return () => {
      disposed = true;
      waiting.clear();
      refresh.current = null;
      timer?.cancel();
    };
  }, [immediate, initialIdsKey, intervalMs, lite, pollingIdsKey, trackPending]);

  const requestRefresh = useCallback<(ids: readonly number[]) => void>((ids) => {
    refresh.current?.(ids);
  }, []);

  return {
    pendingIds: status.pending,
    errors: status.errors,
    requestRefresh,
  };
}

export function useTorrentFilesMap(
  ids: readonly number[],
  refetchMs: number | false = false,
  enabledIds?: ReadonlySet<number>,
  lite = false,
  pollIds?: ReadonlySet<number>,
) {
  const queryClient = useQueryClient();
  const enabled = ids.filter((id) => enabledIds?.has(id) ?? true);
  const polling = pollIds ? ids.filter((id) => pollIds.has(id)) : enabled;
  const initial = pollIds ? ids : polling;
  const initialIdsKey = useMemo<string>(() => initial.join(","), [initial]);
  const pollingIdsKey = useMemo<string>(() => polling.join(","), [polling]);
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: queryKeys.torrentFiles(id, lite),
      queryFn: () => torrentApi.runningTorrentFiles(id),
      staleTime: 5000,
      enabled: refetchMs === false && (enabledIds?.has(id) ?? true),
      retry: false,
    })),
  });
  const processBatch = useCallback<TorrentFilesBatchFn>(
    (batchIds, entries, error) => {
      const errors: Record<number, string> = {};

      if (error) {
        for (const id of batchIds) errors[id] = error.message;

        return errors;
      }

      for (const entry of entries) {
        if (entry.error !== null) {
          errors[entry.id] = entry.error;
          continue;
        }

        const next = entry.files ?? [];
        const key = queryKeys.torrentFiles(entry.id, lite);
        const previous = queryClient.getQueryData<TorrentFileInfo[]>(key);

        if (previous === undefined || !sameTorrentFiles(previous, next)) {
          queryClient.setQueryData<TorrentFileInfo[]>(key, next);
        }
      }

      return errors;
    },
    [lite, queryClient],
  );
  const pollingState = useFilesPolling({
    initialIdsKey,
    pollingIdsKey,
    intervalMs: refetchMs,
    lite,
    immediate: true,
    trackPending: true,
    processBatch,
  });
  const files: Record<number, TorrentFileInfo[] | undefined> = {};
  const pendingIds = new Set<number>();
  const errors: Record<number, string> = {};

  ids.forEach((id, index) => {
    const result = results[index];
    files[id] = result?.data;

    if (result?.isFetching || pollingState.pendingIds.has(id)) pendingIds.add(id);
    const error = result?.error?.message ?? pollingState.errors[id];

    if (error !== undefined) errors[id] = error;
  });

  return { files, pendingIds, errors, requestRefresh: pollingState.requestRefresh };
}

export function useTorrentRouteFiles(
  visibleIds: readonly number[],
  expandedIds: ReadonlySet<number>,
  pollIds: ReadonlySet<number>,
) {
  const queryClient = useQueryClient();
  const fullIds = useMemo<number[]>(
    () => visibleIds.filter((id) => expandedIds.has(id)),
    [visibleIds, expandedIds],
  );
  const pollIdsKey = useMemo<string>(
    () => fullIds.filter((id) => pollIds.has(id)).join(","),
    [fullIds, pollIds],
  );
  const results = useQueries({
    queries: fullIds.map((id) => ({
      queryKey: queryKeys.torrentFiles(id, false),
      queryFn: () => torrentApi.runningTorrentFiles(id),
      staleTime: 0,
      retry: false,
    })),
  });
  const processBatch = useCallback<TorrentFilesBatchFn>(
    (ids, entries, error) => {
      const errors: Record<number, string> = {};

      if (error) {
        for (const id of ids) errors[id] = error.message;

        return errors;
      }

      for (const entry of entries) {
        if (entry.error !== null) {
          errors[entry.id] = entry.error;
          continue;
        }

        const key = queryKeys.torrentFiles(entry.id, false);
        const previous = queryClient.getQueryData<TorrentFileInfo[]>(key);

        if (previous === undefined) {
          ignore(queryClient.invalidateQueries({ queryKey: key, exact: true }));
          continue;
        }

        const merged = mergeLiteTorrentFiles(previous, entry.files ?? []);

        if (merged === null) {
          ignore(queryClient.invalidateQueries({ queryKey: key, exact: true }));
        } else if (merged !== previous) {
          queryClient.setQueryData<TorrentFileInfo[]>(key, merged);
        }
      }

      return errors;
    },
    [queryClient],
  );
  const previousPollIds = useRef<ReadonlySet<number>>(new Set());

  useEffect(() => {
    const previous = previousPollIds.current;
    let changed = previous.size !== pollIds.size;

    for (const id of pollIds) {
      if (previous.has(id)) continue;
      changed = true;
      break;
    }

    if (!changed) return;

    for (const id of previous) {
      if (pollIds.has(id) || !expandedIds.has(id) || !visibleIds.includes(id)) continue;
      ignore(
        queryClient.invalidateQueries({
          queryKey: queryKeys.torrentFiles(id, false),
          exact: true,
        }),
      );
    }

    previousPollIds.current = new Set(pollIds);
  }, [expandedIds, pollIds, queryClient, visibleIds]);
  const polling = useFilesPolling({
    initialIdsKey: pollIdsKey,
    pollingIdsKey: pollIdsKey,
    intervalMs: pollIdsKey.length > 0 ? TORRENT_FILES_POLL_MS : false,
    lite: true,
    immediate: false,
    trackPending: false,
    processBatch,
  });
  const requestRefresh = useCallback<(ids: readonly number[]) => void>(
    (ids) => {
      for (const id of ids) {
        ignore(
          queryClient.invalidateQueries({
            queryKey: queryKeys.torrentFiles(id, false),
            exact: true,
          }),
        );
      }
    },
    [queryClient],
  );
  const files: Record<number, TorrentFileInfo[] | undefined> = {};
  const errors: Record<number, string> = {};
  const resultById = new Map<number, (typeof results)[number]>();

  fullIds.forEach((id, index) => {
    const result = results[index];

    if (result !== undefined) resultById.set(id, result);
  });

  for (const id of visibleIds) {
    const result = resultById.get(id);
    const data =
      result === undefined
        ? queryClient.getQueryData<TorrentFileInfo[]>(queryKeys.torrentFiles(id, false))
        : result.data;

    if (data !== undefined) files[id] = data;
    const message = result?.error?.message ?? polling.errors[id];

    if (message !== undefined) errors[id] = message;
  }

  return { files, errors, requestRefresh };
}
