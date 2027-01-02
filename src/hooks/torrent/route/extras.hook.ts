import { useEffect, useMemo } from "react";

import { useTauriEvent } from "@/hooks/tauri.event.hook";
import { useFolderChanged } from "@/hooks/watcher/changes.watcher.hook";
import type { useTorrentBase } from "@/hooks/torrent/route/base.hook";
import type { useTorrentView } from "@/hooks/torrent/route/view.hook";
import { useTorrentRouteFiles } from "@/hooks/torrent/file.queries.hook";
import { isSameOrInside } from "@/lib/core/watchers/paths.watcher.utils";
import { formatSpeed } from "@/lib/torrent/torrent.common.utils";
import { queueTorrentFiles, setTorrentSpeedLimits as setSpeedLimits } from "@/store/download.store";
import { getSettingsSnapshot } from "@/store/settings.store";

export function useTorrentExtras({
  base,
  view,
}: {
  base: ReturnType<typeof useTorrentBase>;
  view: ReturnType<typeof useTorrentView>;
}) {
  const { torrents, page, navigate, listRef } = base;
  const { visibleIds, expandedIds, pollExpandedIds, lastPage } = view;
  const {
    files: torrentFilesMap,
    errors: torrentFilesErrors,
    requestRefresh,
  } = useTorrentRouteFiles(visibleIds, expandedIds, pollExpandedIds);

  useFolderChanged(
    (payload) => {
      const ids = new Set<number>();

      for (const change of payload.changes) {
        for (const torrent of torrents) {
          if (torrent.save_dir && isSameOrInside(torrent.save_dir, change.path)) {
            ids.add(torrent.id);
          }
        }
      }

      if (ids.size > 0) requestRefresh([...ids]);
    },
    { errorTag: "torrent" },
  );
  const torrentNames = useMemo<string[]>(() => torrents.map((torrent) => torrent.name), [torrents]);

  useEffect(() => {
    if (page > lastPage) {
      navigate({ search: (prev) => ({ ...prev, page: lastPage }), replace: true });
    }
  }, [page, lastPage, navigate]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [listRef]);

  const summary = useMemo<{
    active: number;
    seeding: number;
    peers: number;
    download: number;
    upload: number;
  }>(() => {
    let active = 0;
    let seeding = 0;
    let peers = 0;
    let download = 0;
    let upload = 0;

    for (const torrent of torrents) {
      if (torrent.state === "live") {
        if (torrent.finished) seeding += 1;
        else active += 1;
      }

      peers += torrent.peers_connected;
      download += torrent.download_speed;
      upload += torrent.upload_speed;
    }

    return { active, seeding, peers, download, upload };
  }, [torrents]);

  useTauriEvent<{ paths: string[] }>(
    "tauri://drag-drop",
    (event) => {
      const files = event.payload.paths.filter((path) => path.toLowerCase().endsWith(".torrent"));

      if (files.length > 0) queueTorrentFiles(files);
    },
    { errorTag: "drag-drop" },
  );

  useEffect(() => {
    const { limits: prefs } = getSettingsSnapshot();

    if (prefs.download !== null || prefs.upload !== null) {
      setSpeedLimits(prefs);
    }
  }, []);

  useEffect(() => {
    const suffix =
      summary.download > 0 || summary.upload > 0
        ? ` download ${formatSpeed(summary.download)} upload ${formatSpeed(summary.upload)}`
        : "";
    const next = `iluhaAnime${suffix}`;

    if (document.title !== next) document.title = next;
  }, [summary.download, summary.upload]);

  return { torrentFilesMap, torrentFilesErrors, torrentNames, summary };
}
