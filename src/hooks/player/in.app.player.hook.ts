import { useCallback } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { buildTorrPlaylist, loadWatch, openPlayer } from "@/lib/player/playback.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { withFallback } from "@hullperse/hp_utils/attempt";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { TorrentFileInfo } from "@/types/torrent/torrent";
import type { PlaylistWatch } from "@/types/player/video.player";

export function useTorrentInAppPlayer(
  files: TorrentFileInfo[] | undefined,
  saveDir: string | undefined,
  extraFullPaths: string[] = [],
  torrentId?: number,
): (clickedFullPath: string) => void {
  const { t } = useI18n();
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
      ignore(
        (async () => {
          const stored = await withFallback(loadWatch(clickedFullPath), null);
          const resume = stored && stored.position > 0 ? stored.position : undefined;
          const watch: PlaylistWatch | undefined =
            torrentId === undefined
              ? undefined
              : { kind: "torrent", torrentId, saveDir, anchor: clickedFullPath };
          await openPlayer(playlist.files, resume, playlist.startIndex, watch, stored).catch(
            (error: unknown) => {
              showError(t("player.folder.open.failed.player"), formatErrorDetail(error));
            },
          );
        })(),
      );
    },
    [files, saveDir, extraFullPaths, torrentId, audioExtensions, subtitleExtensions, t],
  );
}
