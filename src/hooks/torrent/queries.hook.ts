import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { torrentApi } from "@/api/torrent.api";
import { useAppQuery } from "@/hooks/app.query.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import {
  pendingRemoveIds,
  torrentErrorText,
  withoutPendingRemoved,
} from "@/lib/torrent/torrent.common.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { showError, showWarning } from "@/lib/core/ui/notification.utils";
import { tr } from "@/lib/locale/i18n.utils";
import { removeSeedPreference } from "@/store/cache.store";
import { torrentAtoms } from "@/store/download.store";
import type {
  FilePriority,
  TorrentCheckResult,
  TorrentFileInfo,
  TorrentInfo,
} from "@/types/torrent/torrent";
import type { RemoveTorrentVars } from "@/types/torrent/torrent.queries";

export const TORRENTS_QUERY_KEY = queryKeys.torrents();
export const torrentFilesKey = (id: number, lite = false) => queryKeys.torrentFiles(id, lite);
export const TORR_LISTEN_PORT_KEY = queryKeys.torrentListenPort();

export function useTorrents(enabled = true) {
  const query = useAppQuery("realtime", {
    queryKey: queryKeys.torrents(),
    queryFn: () =>
      torrentApi
        .listTorrents()
        .then((list) =>
          withoutPendingRemoved(list ?? [], pendingRemoveIds(torrentAtoms.opInFlight.get())),
        ),
    enabled,
    retry: false,
  });

  return query;
}

export function useTorrentListenPort(enabled = true) {
  return useAppQuery("live", {
    queryKey: queryKeys.torrentListenPort(),
    queryFn: () => torrentApi.listenPort(),
    enabled,
    retry: false,
  });
}

export function useDhtStats() {
  return useAppQuery("slow", {
    queryKey: queryKeys.dhtStats(),
    queryFn: () => torrentApi.getDhtStats(),
    retry: false,
  });
}

export function usePartialLeftovers(enabled = true) {
  return useAppQuery("slow", {
    queryKey: queryKeys.partialLeftovers(),
    queryFn: () => torrentApi.listPartialLeftovers(),
    enabled,
    retry: false,
  });
}

function setOpInFlight(id: number, op: "pause" | "resume" | "remove" | null): void {
  const opInFlight = torrentAtoms.opInFlight.get();

  if (op === null) {
    if (opInFlight[id] === undefined) return;
    const next = { ...opInFlight };
    delete next[id];
    torrentAtoms.opInFlight.set(next);

    return;
  }

  torrentAtoms.opInFlight.set({ ...opInFlight, [id]: op });
}

export function usePauseTorrent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { id: number; infoHash?: string; silent?: boolean }) => {
      const { id } = vars;

      if (torrentAtoms.opInFlight.get()[id] !== undefined) return false;
      const prev = queryClient.getQueryData<TorrentInfo[]>(TORRENTS_QUERY_KEY);
      queryClient.setQueryData<TorrentInfo[]>(TORRENTS_QUERY_KEY, (old) =>
        (old ?? []).map((t) => (t.id === id ? { ...t, state: "paused" } : t)),
      );
      setOpInFlight(id, "pause");
      const [, error] = await attempt(torrentApi.pauseTorrent(id, vars.infoHash));
      setOpInFlight(id, null);

      if (error) {
        if (!vars.silent) {
          showError(tr("download.error.pause"), torrentErrorText(error.message, tr));
        }

        if (prev !== undefined) queryClient.setQueryData(TORRENTS_QUERY_KEY, prev);

        return false;
      }

      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });

      return true;
    },
  });
}

export function useResumeTorrent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { id: number; infoHash?: string; silent?: boolean }) => {
      const { id } = vars;

      if (torrentAtoms.opInFlight.get()[id] !== undefined) return false;
      const prev = queryClient.getQueryData<TorrentInfo[]>(TORRENTS_QUERY_KEY);
      queryClient.setQueryData<TorrentInfo[]>(TORRENTS_QUERY_KEY, (old) =>
        (old ?? []).map((t) => (t.id === id ? { ...t, state: "live" } : t)),
      );
      setOpInFlight(id, "resume");
      const [result, error] = await attempt(torrentApi.resumeTorrent(id, vars.infoHash));
      setOpInFlight(id, null);

      if (error) {
        if (!vars.silent) {
          showError(tr("download.error.resume"), torrentErrorText(error.message, tr));
        }

        if (prev !== undefined) queryClient.setQueryData(TORRENTS_QUERY_KEY, prev);

        return false;
      }

      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });

      if (!result) return true;
      queryClient.invalidateQueries({ queryKey: torrentFilesKey(result.id) });

      if (result.rechecked) notifyResumeCheck(result.check);

      return true;
    },
  });
}

function notifyResumeCheck(check: TorrentCheckResult | null): void {
  if (!check) return;

  if (check.missing.length === 0 && check.size_mismatch.length === 0) return;
  const parts = [tr("torrent.resume.external.body", { ok: check.ok, total: check.total })];

  if (check.missing.length > 0) {
    parts.push(tr("torrent.recheck.missing", { count: check.missing.length }));
  }

  if (check.size_mismatch.length > 0) {
    parts.push(tr("torrent.recheck.size", { count: check.size_mismatch.length }));
  }

  showWarning(tr("torrent.resume.external.title"), parts.join(" - "));
}

export function useRemoveTorrent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: RemoveTorrentVars) => {
      const { id } = vars;

      if (!Number.isInteger(id)) return false;

      if (torrentAtoms.opInFlight.get()[id] !== undefined) return false;
      const prev = queryClient.getQueryData<TorrentInfo[]>(TORRENTS_QUERY_KEY);
      setOpInFlight(id, "remove");
      queryClient.setQueryData<TorrentInfo[]>(TORRENTS_QUERY_KEY, (old) =>
        withoutPendingRemoved(old ?? [], new Set([id])),
      );
      const [, error] = await attempt(
        torrentApi.removeTorrent(id, vars.deleteFiles, vars.infoHash),
      );
      setOpInFlight(id, null);
      const partial =
        error?.message.startsWith("torrent deleted, but could not delete files:") === true;

      if (error) {
        if (!partial && prev !== undefined) queryClient.setQueryData(TORRENTS_QUERY_KEY, prev);
        const text = torrentErrorText(error.message, tr);

        if (!vars.silent) {
          if (partial) showWarning(tr("download.error.remove"), text);
          else showError(tr("download.error.remove"), text);
        }

        return false;
      }

      removeSeedPreference(id);
      queryClient.setQueryData<TorrentInfo[]>(TORRENTS_QUERY_KEY, (old) =>
        (old ?? []).filter((t) => t.id !== id),
      );
      queryClient.removeQueries({ queryKey: torrentFilesKey(id) });
      const lastActiveAt = { ...torrentAtoms.lastActiveAt.get() };
      delete lastActiveAt[id];
      torrentAtoms.lastActiveAt.set(lastActiveAt);

      return true;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });
    },
  });
}

export function useUpdateOnlyFiles() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { id: number; indices: number[]; infoHash?: string }) => {
      const [, error] = await attempt(
        torrentApi.updateOnlyFiles(vars.id, vars.indices, vars.infoHash),
      );

      if (error) {
        showError(tr("download.error.update"), torrentErrorText(error.message, tr));
        throw new Error(error.message);
      }
    },
    onMutate: async (vars) => {
      const key = torrentFilesKey(vars.id);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<TorrentFileInfo[]>(key);
      const wanted = new Set(vars.indices);
      queryClient.setQueryData<TorrentFileInfo[]>(key, (old) =>
        old?.map((file) => ({ ...file, selected: wanted.has(file.index) })),
      );

      return { previous };
    },
    onError: (_error, vars, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(torrentFilesKey(vars.id), context.previous);
      }
    },
    onSettled: (_data, _error, vars) => {
      queryClient.invalidateQueries({ queryKey: torrentFilesKey(vars.id) });
    },
  });
}

export function useSetFilePriority() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: {
      id: number;
      fileIndices: number[];
      priority: FilePriority;
      infoHash?: string;
    }) => {
      const [, error] = await attempt(
        torrentApi.setFilePriority(vars.id, vars.fileIndices, vars.priority, vars.infoHash),
      );

      if (error) {
        showError(tr("download.error.priority"), torrentErrorText(error.message, tr));
        throw new Error(error.message);
      }
    },
    onMutate: async (vars) => {
      const key = torrentFilesKey(vars.id);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<TorrentFileInfo[]>(key);
      const wanted = new Set(vars.fileIndices);
      queryClient.setQueryData<TorrentFileInfo[]>(key, (old) =>
        old?.map((file) => (wanted.has(file.index) ? { ...file, priority: vars.priority } : file)),
      );

      return { previous };
    },
    onError: (_error, vars, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(torrentFilesKey(vars.id), context.previous);
      }
    },
    onSettled: (_data, _error, vars) => {
      queryClient.invalidateQueries({ queryKey: torrentFilesKey(vars.id) });
    },
  });
}

function patchTorrentInfo(
  queryClient: QueryClient,
  id: number,
  patch: Partial<TorrentInfo>,
): TorrentInfo[] | undefined {
  const previous = queryClient.getQueryData<TorrentInfo[]>(TORRENTS_QUERY_KEY);
  queryClient.setQueryData<TorrentInfo[]>(TORRENTS_QUERY_KEY, (old) =>
    old?.map((item) => (item.id === id ? { ...item, ...patch } : item)),
  );

  return previous;
}

export function useSequentialDownload() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { id: number; enabled: boolean; infoHash?: string }) => {
      const [, error] = await attempt(
        torrentApi.setSequentialDownload(vars.id, vars.enabled, vars.infoHash),
      );

      if (error) {
        showError(tr("download.error.sequential"), torrentErrorText(error.message, tr));
        throw new Error(error.message);
      }
    },
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: TORRENTS_QUERY_KEY });
      const previous = patchTorrentInfo(queryClient, vars.id, {
        sequential_download: vars.enabled,
      });

      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(TORRENTS_QUERY_KEY, context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });
    },
  });
}

export function useSetDownloadOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { id: number; indices: number[]; infoHash?: string }) => {
      const [, error] = await attempt(
        torrentApi.setTorrDownloadOrder(vars.id, vars.indices, vars.infoHash),
      );

      if (error) {
        showError(tr("download.error.order"), torrentErrorText(error.message, tr));
        throw new Error(error.message);
      }
    },
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: TORRENTS_QUERY_KEY });
      const previous = patchTorrentInfo(queryClient, vars.id, { download_order: vars.indices });

      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(TORRENTS_QUERY_KEY, context.previous);
      }
    },
    onSettled: (_data, _error, vars) => {
      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: torrentFilesKey(vars.id) });
    },
  });
}

export function useSetTorrentAlias() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { id: number; alias: string | null; infoHash?: string }) => {
      const [, error] = await attempt(
        torrentApi.setTorrentAlias(vars.id, vars.alias, vars.infoHash),
      );

      if (error) {
        showError(tr("download.error.alias"), torrentErrorText(error.message, tr));
        throw new Error(error.message);
      }
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: TORRENTS_QUERY_KEY });
      const previous = queryClient.getQueryData<TorrentInfo[]>(TORRENTS_QUERY_KEY);

      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(TORRENTS_QUERY_KEY, context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });
    },
  });
}

export function useRedownloadFile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { id: number; fileIndex: number; infoHash: string }) => {
      const [newId, error] = await attempt(
        torrentApi.redownloadFile(vars.id, vars.fileIndex, vars.infoHash),
      );

      if (error) {
        showError(tr("download.error.redownload"), torrentErrorText(error.message, tr));

        return null;
      }

      if (newId !== null) queryClient.invalidateQueries({ queryKey: torrentFilesKey(newId) });

      return newId;
    },
  });
}

export function useRecheckTorrent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { id: number; infoHash?: string; silent?: boolean }) => {
      const [result, error] = await attempt(torrentApi.recheckTorrent(vars.id, vars.infoHash));

      if (error) {
        if (!vars.silent) {
          showError(tr("download.error.recheck"), torrentErrorText(error.message, tr));
        }

        return null;
      }

      queryClient.invalidateQueries({ queryKey: torrentFilesKey(vars.id) });

      return result;
    },
  });
}

export function useRecheckPausedTorr() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { id: number; infoHash?: string }) => {
      const [result, error] = await attempt(
        torrentApi.recheckPausedTorrent(vars.id, vars.infoHash),
      );

      if (error) {
        showError(tr("download.error.recheck"), torrentErrorText(error.message, tr));

        return null;
      }

      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });

      if (result) queryClient.invalidateQueries({ queryKey: torrentFilesKey(result.id) });

      return result;
    },
  });
}

export function useAddTorrentTracker() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: {
      id: number;
      tracker: string;
      infoHash: string;
      silent?: boolean;
    }) => {
      const [, error] = await attempt(
        torrentApi.addTorrentTracker(vars.id, vars.tracker, vars.infoHash),
      );

      if (error) {
        if (!vars.silent) {
          showError(tr("download.error.tracker.add"), torrentErrorText(error.message, tr));
        }

        return false;
      }

      queryClient.invalidateQueries({ queryKey: queryKeys.torrentDiagnostics(vars.id) });
      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });

      return true;
    },
  });
}

export function useRemoveTorrTrack() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (vars: { id: number; tracker: string; infoHash: string }) => {
      const [, error] = await attempt(
        torrentApi.removeTorrentTracker(vars.id, vars.tracker, vars.infoHash),
      );

      if (error) {
        showError(tr("download.error.tracker.remove"), torrentErrorText(error.message, tr));

        return false;
      }

      queryClient.invalidateQueries({ queryKey: queryKeys.torrentDiagnostics(vars.id) });
      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });

      return true;
    },
  });
}
