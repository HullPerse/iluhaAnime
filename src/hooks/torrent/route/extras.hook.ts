import { useEffect, useMemo } from "react";

import { useTauriEvent } from "@/hooks/tauri.event.hook";
import { useFolderChanged } from "@/hooks/watcher/changes.watcher.hook";
import type { useTorrentBase } from "@/hooks/torrent/route/base.hook";
import type { useTorrentView } from "@/hooks/torrent/route/view.hook";
import { useTorrentFilesMap } from "@/hooks/torrent/file.queries.hook";
import { isSameOrInside } from "@/lib/core/watchers/paths.watcher.utils";
import { countLiveTorrents, formatSpeed } from "@/lib/torrent/torrent.common.utils";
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
  const { visibleIds, expandedIds, lastPage } = view;
  const {
    files: torrentFilesMap,
    errors: torrentFilesErrors,
    requestRefresh,
  } = useTorrentFilesMap(visibleIds, 5000, expandedIds);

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
    const { active, seeding } = countLiveTorrents(torrents);

    return {
      active,
      seeding,
      peers: torrents.reduce((total, item) => total + item.peers_connected, 0),
      download: torrents.reduce((total, item) => total + item.download_speed, 0),
      upload: torrents.reduce((total, item) => total + item.upload_speed, 0),
    };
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
    const totalDl = torrents.reduce((s, t) => s + t.download_speed, 0);
    const totalUl = torrents.reduce((s, t) => s + t.upload_speed, 0);
    const suffix =
      totalDl > 0 || totalUl > 0
        ? ` download ${formatSpeed(totalDl)} upload ${formatSpeed(totalUl)}`
        : "";
    const next = `iluhaAnime${suffix}`;

    if (document.title !== next) document.title = next;
  }, [torrents]);

  return { torrentFilesMap, torrentFilesErrors, torrentNames, summary };
}
