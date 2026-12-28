import { useCallback } from "react";

import { torrentApi } from "@/api/torrent.api";
import { useI18n } from "@/hooks/i18n.hook";
import {
  usePauseTorrent,
  useRecheckPausedTorr,
  useRecheckTorrent,
  useRedownloadFile,
  useRemoveTorrent,
  useResumeTorrent,
  useSetDownloadOrder,
  useSetFilePriority,
  useSequentialDownload,
  useUpdateOnlyFiles,
} from "@/hooks/torrent/queries.hook";
import { describeRecheck } from "@/lib/core/system/recheck.utils";
import { applyTorrentUpdate } from "@/lib/torrent/torrent.update.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import { setSeedPreference } from "@/store/cache.store";
import { prepTorrDownload } from "@/store/download.store";
import { addNotification } from "@/store/notification.store";
import type {
  FilePriority,
  TorrentDetailFile,
  TorrentDetails,
  TorrentInfo,
  TorrentQueueApply,
} from "@/types/torrent/torrent";
import type { TorrentItemActions } from "@/types/core/actions";

export function useTorrentItemActions(item: TorrentInfo): TorrentItemActions {
  const pauseMutation = usePauseTorrent();
  const resumeMutation = useResumeTorrent();
  const removeMutation = useRemoveTorrent();
  const updateOnlyFilesMut = useUpdateOnlyFiles();
  const setPriorityMutation = useSetFilePriority();
  const setOrderMutation = useSetDownloadOrder();
  const setSequentialMutation = useSequentialDownload();
  const redownloadMutation = useRedownloadFile();
  const recheckMutation = useRecheckTorrent();
  const recheckPausedMutation = useRecheckPausedTorr();
  const { t } = useI18n();
  const id = item.id;
  const infoHash = item.info_hash;

  const handlePause = useCallback<() => void>(() => {
    pauseMutation.mutate({ id, infoHash });
  }, [pauseMutation, id, infoHash]);
  const handleResume = useCallback<() => void>(() => {
    resumeMutation.mutate({ id, infoHash });
  }, [resumeMutation, id, infoHash]);
  const handleSeedChange = useCallback<(enabled: boolean) => void>(
    (enabled: boolean) => {
      setSeedPreference(id, enabled);

      if (enabled) resumeMutation.mutate({ id, infoHash });
      else pauseMutation.mutate({ id, infoHash });
    },
    [resumeMutation, pauseMutation, id, infoHash],
  );
  const handleRemove = useCallback<(deleteFiles: boolean) => void>(
    (deleteFiles: boolean) => {
      removeMutation.mutate({ id, deleteFiles, infoHash });
    },
    [removeMutation, id, infoHash],
  );
  const handleUpdateFiles = useCallback<(indices: number[]) => void>(
    (indices: number[]) => {
      updateOnlyFilesMut.mutate({ id, indices, infoHash });
    },
    [updateOnlyFilesMut, id, infoHash],
  );
  const handlePriorityChange = useCallback<(indices: number[], priority: FilePriority) => void>(
    (indices: number[], priority: FilePriority) => {
      setPriorityMutation.mutate({ id, fileIndices: indices, priority, infoHash });
    },
    [setPriorityMutation, id, infoHash],
  );
  const handleSetSequential = useCallback<(enabled: boolean) => void>(
    (enabled: boolean) => {
      setSequentialMutation.mutate({ id, enabled, infoHash });
    },
    [setSequentialMutation, id, infoHash],
  );
  const handleApplyQueue = useCallback<(payload: TorrentQueueApply) => Promise<boolean>>(
    async (payload: TorrentQueueApply) => {
      if (payload.enableSequential) {
        const [, error] = await attempt(
          setSequentialMutation.mutateAsync({ id, enabled: true, infoHash }),
        );

        if (error) return false;
      }

      if (payload.selected.length > 0) {
        const [, error] = await attempt(
          setPriorityMutation.mutateAsync({
            id,
            fileIndices: payload.selected,
            priority: "normal",
            infoHash,
          }),
        );

        if (error) return false;
      }

      if (payload.deselected.length > 0) {
        const [, error] = await attempt(
          setPriorityMutation.mutateAsync({
            id,
            fileIndices: payload.deselected,
            priority: "do_not_download",
            infoHash,
          }),
        );

        if (error) return false;
      }

      const [, error] = await attempt(
        setOrderMutation.mutateAsync({ id, indices: payload.order, infoHash }),
      );

      return !error;
    },
    [setSequentialMutation, setPriorityMutation, setOrderMutation, id, infoHash],
  );
  const handleRecreate = useCallback<() => Promise<void>>(async () => {
    const removed = await removeMutation.mutateAsync({
      id,
      deleteFiles: false,
      infoHash,
    });

    if (!removed) return;
    prepTorrDownload(`magnet:?xt=urn:btih:${infoHash}`);
  }, [removeMutation, id, infoHash]);
  const handleRedownload = useCallback<(fileIndex: number) => void>(
    (fileIndex: number) => {
      redownloadMutation.mutate({ id, fileIndex, infoHash });
    },
    [redownloadMutation, id, infoHash],
  );
  const handleRecheckPaused = useCallback<() => void>(() => {
    recheckPausedMutation.mutate({ id, infoHash });
  }, [recheckPausedMutation, id, infoHash]);
  const handleRecheck = useCallback<() => Promise<void>>(async () => {
    const result = await recheckMutation.mutateAsync({ id, infoHash });

    if (!result) return;
    const notice = describeRecheck(result, t);
    addNotification(t("torrent.recheck.title"), notice.tone, notice.message);
  }, [recheckMutation, t, id, infoHash]);
  const handleUpdateRequest = useCallback<
    (request: { added: TorrentDetailFile[]; details: TorrentDetails }) => Promise<void>
  >(
    async (request: { added: TorrentDetailFile[]; details: TorrentDetails }) => {
      const [origin] = await attempt(torrentApi.getTorrentSource(id, infoHash));

      if (!origin) return;
      ignore(applyTorrentUpdate(item, origin, request.details, request.added));
    },
    [id, infoHash, item],
  );

  return {
    onPause: handlePause,
    onResume: handleResume,
    onSeedChange: handleSeedChange,
    onRemove: handleRemove,
    onUpdateFiles: handleUpdateFiles,
    onFilePriorityChange: handlePriorityChange,
    onSetSequential: handleSetSequential,
    onApplyQueue: handleApplyQueue,
    onRecreate: handleRecreate,
    onRedownload: handleRedownload,
    onRecheck: handleRecheck,
    onRecheckPaused: handleRecheckPaused,
    onUpdateRequest: handleUpdateRequest,
  };
}
