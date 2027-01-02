import { useCallback } from "react";

import { buildTorrPlaylist, openNativeLocal } from "@/lib/player/playback.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { ignore } from "@/lib/core/shared/promise.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { TorrentFileInfo } from "@/types/torrent/torrent";

export function useTorrentInAppPlayer(
  files: TorrentFileInfo[] | undefined,
  saveDir: string | undefined,
  extraFullPaths: string[] = [],
  torrent?: { id: number; infoHash: string },
): (clickedFullPath: string) => void {
  const audioExtensions = useCell(settingsAtoms.audioExtensions);
  const subtitleExtensions = useCell(settingsAtoms.subtitleExtensions);

  return useCallback<(clickedFullPath: string) => void>(
    (clickedFullPath: string) => {
      if (!files || !saveDir) return;
      const trackExts = new Set([...audioExtensions, ...subtitleExtensions]);
      const playlist = buildTorrPlaylist(
        files,
        saveDir,
        clickedFullPath,
        trackExts,
        extraFullPaths,
      );

      if (!playlist) return;
      ignore(openNativeLocal(clickedFullPath, playlist.files, torrent));
    },
    [files, saveDir, extraFullPaths, torrent, audioExtensions, subtitleExtensions],
  );
}
