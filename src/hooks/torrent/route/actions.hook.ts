import { useCallback } from "react";

import type { TorrentSort } from "@/config/search/torrent.search.config";
import { TORRENTS_QUERY_KEY } from "@/hooks/torrent/queries.hook";
import type { useTorrentRoute } from "@/hooks/torrent/route/root.hook";
import { setSeedPreference } from "@/store/cache.store";
import { setTorrentSpeedLimits as setSpeedLimits } from "@/store/download.store";
import type { CreatedTorrent } from "@/types/torrent/torrent";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";

export function useTorrentActions(route: ReturnType<typeof useTorrentRoute>) {
  const {
    downloadInput,
    uploadInput,
    setSelected,
    setExpanded,
    setSort,
    setShowMagnetModal,
    setShowCreateModal,
    runBulk,
    problemTorrents,
    selectedTorrents,
    requestRemove,
    filteredTorrents,
    confirmRemove,
    recreateTargets,
    setRecreateTargets,
    recreateTorrents,
    queryClient,
  } = route;

  const handleSpeedLimits = useCallback<() => void>(() => {
    const download = downloadInput === "" ? null : Number(downloadInput);
    const upload = uploadInput === "" ? null : Number(uploadInput);

    if (download !== null && (isNaN(download) || download <= 0)) return;

    if (upload !== null && (isNaN(upload) || upload <= 0)) return;
    setSpeedLimits({ download, upload });
  }, [downloadInput, uploadInput]);

  const handleToggleSelected = useCallback<(id: number, value: boolean) => void>(
    (id: number, value: boolean) => {
      setSelected((prev) => {
        const next = new Set(prev);

        if (value) next.add(id);
        else next.delete(id);

        return next;
      });
    },
    [setSelected],
  );

  const handleToggleExpanded = useCallback<(id: number) => void>(
    (id: number) => {
      setExpanded((prev) => {
        const next = new Set(prev);

        if (next.has(id)) next.delete(id);
        else next.add(id);

        return next;
      });
    },
    [setExpanded],
  );

  const handleSetSort = useCallback<(v: TorrentSort) => void>((v) => setSort(v), [setSort]);
  const handleClick = useCallback<() => void>(() => setShowMagnetModal(true), [setShowMagnetModal]);
  const handleButtonClick = useCallback<() => void>(
    () => setShowCreateModal(true),
    [setShowCreateModal],
  );
  const handleRunBulk = useCallback<() => Promise<void>>(
    () => runBulk("recheck", problemTorrents),
    [runBulk, problemTorrents],
  );
  const handlePause = useCallback<() => Promise<void>>(
    () => runBulk("pause", selectedTorrents),
    [runBulk, selectedTorrents],
  );
  const handleResume = useCallback<() => Promise<void>>(
    () => runBulk("resume", selectedTorrents),
    [runBulk, selectedTorrents],
  );
  const handleRecheck = useCallback<() => Promise<void>>(
    () => runBulk("recheck", selectedTorrents),
    [runBulk, selectedTorrents],
  );
  const handleRequestRemove = useCallback<() => void>(
    () => requestRemove(selectedTorrents),
    [requestRemove, selectedTorrents],
  );
  const handleSetSelected = useCallback<() => void>(
    () => setSelected(new Set(filteredTorrents.map((torrent) => torrent.id))),
    [setSelected, filteredTorrents],
  );
  const handleClear = useCallback<() => void>(() => setSelected(new Set()), [setSelected]);
  const handleConfirmRemove = useCallback<() => void>(() => confirmRemove(true), [confirmRemove]);
  const handleKeepFiles = useCallback<() => void>(() => confirmRemove(false), [confirmRemove]);
  const handleConfirm = useCallback<() => void>(() => {
    const targets = recreateTargets;
    setRecreateTargets([]);
    recreateTorrents(targets).catch((error) => reportBackgroundError("torrent.recreate", error));
  }, [recreateTargets, setRecreateTargets, recreateTorrents]);
  const handleCancel = useCallback<() => void>(() => setRecreateTargets([]), [setRecreateTargets]);
  const handleClose = useCallback<() => void>(() => setRecreateTargets([]), [setRecreateTargets]);
  const handleCreated = useCallback<(created: CreatedTorrent) => void>(
    (created) => {
      setSeedPreference(created.id, true);
      queryClient.invalidateQueries({ queryKey: TORRENTS_QUERY_KEY });
    },
    [queryClient],
  );

  return {
    handleSpeedLimits,
    handleToggleSelected,
    handleToggleExpanded,
    handleSetSort,
    handleClick,
    handleButtonClick,
    handleRunBulk,
    handlePause,
    handleResume,
    handleRecheck,
    handleRequestRemove,
    handleSetSelected,
    handleClear,
    handleConfirmRemove,
    handleKeepFiles,
    handleConfirm,
    handleCancel,
    handleClose,
    handleCreated,
  };
}
