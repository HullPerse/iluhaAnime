import { open } from "@tauri-apps/plugin-dialog";
import type { Dispatch, SetStateAction } from "react";
import { useCallback, useMemo, useState } from "react";
import * as z from "zod/mini";

import { useAppQuery } from "@/hooks/app.query.hook";
import type { useI18n } from "@/hooks/i18n.hook";
import { useWatchPlayerFolders } from "@/hooks/player/watch.folders.hook";
import { useTorrentFilesMap } from "@/hooks/torrent/file.queries.hook";
import { attempt, attemptRetry } from "@hullperse/hp_utils/attempt";
import { isString } from "@hullperse/hp_utils/is";
import { useCell } from "@hullperse/hp_utils/react";
import { unwrapOr } from "@hullperse/hp_utils/result";
import { PLAYLIST_FILE_EXTENSIONS } from "@/config/player/playlist.config";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { parseValue } from "@/lib/core/persistence/schema.utils";
import { invokeTyped } from "@/lib/core/system/invoke.utils";
import { formatErrorDetail, showError } from "@/lib/core/ui/notification.utils";
import { loadWatch, openPlayer } from "@/lib/player/playback.utils";
import { isCurrentDownload } from "@/lib/torrent/torrent.common.utils";
import { addCategory, categoryAtoms } from "@/store/category.store";
import type { FolderNode, TorrentInfo } from "@/types/torrent/torrent";
import type { FFMPEGStatus } from "@/types/ui/settings";

const FfprobeSchema = z.boolean();

function usePlayerFfmpegStatus() {
  const [ffmpegOverride, setFfmpegOverride] = useState<FFMPEGStatus | null>(null);
  const { data: ffprobeOk } = useAppQuery("live", {
    queryKey: queryKeys.checkFfprobe(),
    queryFn: async () => {
      const [value, error] = await attemptRetry(() => invokeTyped<unknown>("check_ffprobe"), {
        attempts: 2,
        delay: 200,
      });

      if (error !== null) return false;

      return unwrapOr(parseValue(value, FfprobeSchema), false);
    },
    staleTime: 0,
  });
  let probeStatus: FFMPEGStatus = "checking";

  if (ffprobeOk === true) probeStatus = "ok";
  else if (ffprobeOk === false) probeStatus = "missing";
  const ffmpegStatus: FFMPEGStatus = ffmpegOverride ?? probeStatus;

  return { ffmpegStatus, setFfmpegOverride };
}

export function usePlayerRouteData({
  t,
  setOpeningFile,
  torrents,
  folderTrees,
  hiddenPlayerFolders,
  hiddenPlayerTorrents,
  savedFolderPaths,
  expanded,
  setExpanded,
  videoExtensions,
  setPendDeleteCat,
}: {
  t: ReturnType<typeof useI18n>["t"];
  setOpeningFile: Dispatch<SetStateAction<boolean>>;
  torrents: TorrentInfo[];
  folderTrees: FolderNode[];
  hiddenPlayerFolders: string[];
  hiddenPlayerTorrents: string[];
  savedFolderPaths: string[];
  expanded: Set<number>;
  setExpanded: Dispatch<SetStateAction<Set<number>>>;
  videoExtensions: string[];
  setPendDeleteCat: Dispatch<SetStateAction<string | null>>;
}) {
  const hiddenFolderItems = useMemo<{ path: string; name: string }[]>(() => {
    const names = new Map<string, string>();
    const visit = (node: FolderNode) => {
      names.set(node.path, node.name);
      node.children.forEach(visit);
    };

    folderTrees.forEach(visit);

    return hiddenPlayerFolders.map((path) => ({
      path,
      name: names.get(path) ?? path.split(/[\\/]/).filter(Boolean).pop() ?? path,
    }));
  }, [folderTrees, hiddenPlayerFolders]);

  const hiddenTorrentItems = useMemo<{ infoHash: string; name: string }[]>(
    () =>
      hiddenPlayerTorrents.map((infoHash) => ({
        infoHash,
        name: torrents.find((torrent) => torrent.info_hash === infoHash)?.name ?? infoHash,
      })),
    [hiddenPlayerTorrents, torrents],
  );

  const { ffmpegStatus, setFfmpegOverride } = usePlayerFfmpegStatus();

  const allTorrentIds = useMemo<number[]>(() => torrents.map((t) => t.id), [torrents]);
  const pollingTorrentIds = useMemo<Set<number>>(() => {
    const ids = new Set<number>();

    for (const torrent of torrents) {
      if (isCurrentDownload(torrent) || expanded.has(torrent.id)) ids.add(torrent.id);
    }

    return ids;
  }, [expanded, torrents]);
  const { files: torrentFilesMap, pendingIds: torrentPendingIds } = useTorrentFilesMap(
    allTorrentIds,
    10000,
    undefined,
    true,
    pollingTorrentIds,
  );
  const torrentSaveDirsKey = useMemo<string>(
    () =>
      [
        ...new Set(
          torrents.map((torrent) => torrent.save_dir).filter((dir): dir is string => !!dir),
        ),
      ]
        .sort()
        .join("\n"),
    [torrents],
  );
  useWatchPlayerFolders(savedFolderPaths, torrentSaveDirsKey);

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

  const categories = useCell(categoryAtoms.categories);

  const handleCreateCategory = useCallback<() => void>(() => {
    addCategory(t("player.route.new.category"));
  }, [t]);

  const handleRemoveCategory = useCallback<(id: string) => void>(
    (id: string) => {
      setPendDeleteCat(id);
    },
    [setPendDeleteCat],
  );

  const handleOpenFile = async () => {
    setOpeningFile(true);
    const [, error] = await attempt(
      (async () => {
        const path = await open({
          directory: false,
          multiple: false,
          filters: [
            {
              name: t("player.media.playlist.filter"),
              extensions: [...videoExtensions, ...PLAYLIST_FILE_EXTENSIONS],
            },
          ],
        });

        if (!isString(path)) return;
        const [stored] = await attempt(loadWatch(path));
        await openPlayer([path], stored?.position || undefined, 0, undefined, stored ?? undefined);
      })(),
    );
    setOpeningFile(false);

    if (error) showError(t("player.folder.open.failed.player"), formatErrorDetail(error));
  };

  return {
    hiddenFolderItems,
    hiddenTorrentItems,
    ffmpegStatus,
    setFfmpegOverride,
    torrentFilesMap,
    torrentPendingIds,
    categories,
    handleToggleExpanded,
    handleCreateCategory,
    handleRemoveCategory,
    handleOpenFile,
  };
}
