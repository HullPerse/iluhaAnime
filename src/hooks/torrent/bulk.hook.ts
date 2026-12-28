import type { TorrentBulkApi } from "@/types/torrent/bulk";
import { useCallback, useState } from "react";

import { torrentApi } from "@/api/torrent.api";
import { useI18n } from "@/hooks/i18n.hook";
import {
  useAddTorrentTracker,
  usePauseTorrent,
  useRecheckTorrent,
  useRemoveTorrent,
  useResumeTorrent,
} from "@/hooks/torrent/queries.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { BULK_CONCURRENCY, applyBulkAction, splitRecheckOutcome } from "@/lib/torrent/bulk.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { attemptAllLimit } from "@hullperse/hp_utils/result";
import { prepTorrDownload } from "@/store/download.store";
import { addNotification } from "@/store/notification.store";
import type { TorrentBulkKind, TorrentBulkPayload } from "@/types/torrent/bulk";
import type { SpeedLimits, TorrentInfo } from "@/types/torrent/torrent";

export function useTorrentBulk(): TorrentBulkApi {
  const {
    t,
    pauseMutation,
    resumeMutation,
    removeMutation,
    recheckMutation,
    addTrackerMutation,
    bulkBusy,
    setBulkBusy,
    recreateTargets,
    setRecreateTargets,
    recreateTorrents,
  } = useLogicPart1();

  const runBulk = useCallback<
    (
      kind: TorrentBulkKind,
      targets: TorrentInfo[],
      deleteFiles?: boolean,
      payload?: TorrentBulkPayload,
    ) => Promise<void>
  >(
    async (
      kind: TorrentBulkKind,
      targets: TorrentInfo[],
      deleteFiles = false,
      payload?: TorrentBulkPayload,
    ) => {
      if (targets.length === 0 || bulkBusy) return;
      setBulkBusy(true);

      try {
        const total = targets.length;
        const reportFailures = (done: number) => {
          if (done >= total) return;
          addNotification(
            t("torrent.bulk.title"),
            "error",
            t("torrent.bulk.done", { done, failed: total - done }),
          );
        };

        await attempt(
          (async () => {
            if (kind === "remove") {
              const outcomes = await attemptAllLimit(targets, BULK_CONCURRENCY, (torrent) =>
                removeMutation.mutateAsync({
                  id: torrent.id,
                  deleteFiles,
                  infoHash: torrent.info_hash,
                  silent: true,
                }),
              );
              const done = outcomes.filter(
                (outcome) => outcome.ok && Boolean(outcome.value),
              ).length;
              reportFailures(done);

              return;
            }

            if (kind === "recheck") {
              const results = await Promise.all(
                targets.map((torrent) =>
                  recheckMutation.mutateAsync({
                    id: torrent.id,
                    infoHash: torrent.info_hash,
                    silent: true,
                  }),
                ),
              );
              const { lost, failed } = splitRecheckOutcome(targets, results);

              if (failed > 0) {
                addNotification(
                  t("torrent.bulk.title"),
                  "error",
                  t("torrent.bulk.recheck.done", {
                    done: targets.length - failed,
                    failed,
                  }),
                );
              }

              if (lost.length > 0) setRecreateTargets(lost);

              return;
            }

            if (kind === "trackers" && payload?.tracker !== undefined) {
              const tracker = payload.tracker;
              const { done, failed } = await applyBulkAction(targets, (torrent) =>
                addTrackerMutation.mutateAsync({
                  id: torrent.id,
                  tracker,
                  infoHash: torrent.info_hash,
                  silent: true,
                }),
              );

              if (failed > 0) {
                addNotification(
                  t("torrent.bulk.title"),
                  "error",
                  t("torrent.bulk.done", { done, failed }),
                );
              }

              return;
            }

            if (kind === "limits") {
              const downloadBps =
                payload?.downloadBps != null ? Math.round(payload.downloadBps * 1024) : null;
              const uploadBps =
                payload?.uploadBps != null ? Math.round(payload.uploadBps * 1024) : null;
              const { done, failed } = await applyBulkAction(targets, (torrent) =>
                torrentApi.setTorrentLimits(
                  torrent.id,
                  { downloadBps, uploadBps },
                  torrent.info_hash,
                ),
              );

              if (failed > 0) {
                addNotification(
                  t("torrent.bulk.title"),
                  "error",
                  t("torrent.bulk.done", { done, failed }),
                );
              }

              return;
            }

            const { done, failed } = await applyBulkAction(targets, (torrent) =>
              kind === "pause"
                ? pauseMutation.mutateAsync({
                    id: torrent.id,
                    infoHash: torrent.info_hash,
                    silent: true,
                  })
                : resumeMutation.mutateAsync({
                    id: torrent.id,
                    infoHash: torrent.info_hash,
                    silent: true,
                  }),
            );

            if (failed > 0) {
              addNotification(
                t("torrent.bulk.title"),
                "error",
                t("torrent.bulk.done", { done, failed }),
              );
            }
          })(),
        );
      } finally {
        setBulkBusy(false);
      }
    },
    [
      addTrackerMutation,
      bulkBusy,
      pauseMutation,
      recheckMutation,
      removeMutation,
      resumeMutation,
      t,
      setBulkBusy,
      setRecreateTargets,
    ],
  );

  return {
    bulkBusy,
    recreateTargets,
    setRecreateTargets,
    recreateTorrents,
    runBulk,
  };
}

export function useTorrentBulkDialogs(
  selectedTorrents: TorrentInfo[],
  runBulk: TorrentBulkApi["runBulk"],
) {
  const [removeTargets, setRemoveTargets] = useState<TorrentInfo[] | null>(null);
  const [trackersOpen, setTrackersOpen] = useState<boolean>(false);
  const [limitsOpen, setLimitsOpen] = useState<boolean>(false);

  const confirmRemove = useCallback<(deleteFiles: boolean) => void>(
    (deleteFiles: boolean) => {
      const targets = removeTargets;

      if (!targets) return;
      setRemoveTargets(null);
      ignore(runBulk("remove", targets, deleteFiles));
    },
    [removeTargets, runBulk],
  );

  const applyTrackers = useCallback<(tracker: string) => void>(
    (tracker: string) => {
      setTrackersOpen(false);
      ignore(runBulk("trackers", selectedTorrents, false, { tracker }));
    },
    [runBulk, selectedTorrents],
  );

  const applyLimits = useCallback<(limits: SpeedLimits) => void>(
    (limits: SpeedLimits) => {
      setLimitsOpen(false);
      ignore(
        runBulk("limits", selectedTorrents, false, {
          downloadBps: limits.download,
          uploadBps: limits.upload,
        }),
      );
    },
    [runBulk, selectedTorrents],
  );

  return {
    removeTargets,
    requestRemove: setRemoveTargets,
    confirmRemove,
    closeRemove: () => setRemoveTargets(null),
    trackersOpen,
    openTrackers: () => setTrackersOpen(true),
    closeTrackers: () => setTrackersOpen(false),
    applyTrackers,
    limitsOpen,
    openLimits: () => setLimitsOpen(true),
    closeLimits: () => setLimitsOpen(false),
    applyLimits,
  };
}

function useLogicPart1() {
  const { t } = useI18n();
  const pauseMutation = usePauseTorrent();
  const resumeMutation = useResumeTorrent();
  const removeMutation = useRemoveTorrent();
  const recheckMutation = useRecheckTorrent();
  const addTrackerMutation = useAddTorrentTracker();
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);
  const [recreateTargets, setRecreateTargets] = useState<TorrentInfo[]>([]);

  const recreateTorrents = useCallback<(targets: TorrentInfo[]) => Promise<void>>(
    async (targets: TorrentInfo[]) => {
      await applyBulkAction(targets, (torrent) =>
        removeMutation
          .mutateAsync({
            id: torrent.id,
            deleteFiles: false,
            infoHash: torrent.info_hash,
          })
          .then((removed) => {
            if (removed) prepTorrDownload(`magnet:?xt=urn:btih:${torrent.info_hash}`);

            return null;
          }),
      );
    },
    [removeMutation],
  );

  return {
    t,
    pauseMutation,
    resumeMutation,
    removeMutation,
    recheckMutation,
    addTrackerMutation,
    bulkBusy,
    setBulkBusy,
    recreateTargets,
    setRecreateTargets,
    recreateTorrents,
  };
}
