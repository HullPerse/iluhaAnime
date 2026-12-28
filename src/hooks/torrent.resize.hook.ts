import { useCallback, type RefObject } from "react";

import { TORRENT_LIST_MAX_HEIGHT, TORRENT_MIN_HEIGHT } from "@/config/torrent/torrents.config";
import { useBottomResize } from "@/hooks/folder.resize.hook";
import { maxFolderHeight } from "@/lib/ui/folder.utils";
import { playerVisibility } from "@/lib/player/player.visibility.utils";
import { useRecordValue } from "@/hooks/settings.record.hook";
import { settingsAtoms } from "@/store/settings.store";

export function useTorrentCardResize(infoHash: string, rootRef: RefObject<HTMLElement | null>) {
  const savedHeight = useRecordValue(settingsAtoms.playerTorrentHeights, infoHash);
  const viewportMax = maxFolderHeight();
  const appliedHeight = savedHeight !== undefined ? Math.min(savedHeight, viewportMax) : undefined;

  const getStartHeight = useCallback<() => number | undefined>(
    () => rootRef.current?.querySelector<HTMLElement>("[data-torrent-file-list]")?.clientHeight,
    [rootRef],
  );

  const { dragging, previewHeight, beginDrag, adjust } = useBottomResize({
    height: appliedHeight ?? TORRENT_LIST_MAX_HEIGHT,
    minHeight: TORRENT_MIN_HEIGHT,
    maxHeight: viewportMax,
    getStartHeight,
    onResizeEnd: (height) => playerVisibility.setTorrHeight(infoHash, height),
  });

  return {
    listHeight: dragging && previewHeight !== null ? previewHeight : appliedHeight,
    beginDrag,
    adjust,
  };
}
