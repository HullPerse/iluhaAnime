import type { Cell } from "@hullperse/hp_utils/types";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, useMemo, useCallback } from "react";
import { FOLDER_ROW_HEIGHT } from "@/config/system/folders.config";
import { useFolderTree } from "@/hooks/player/folder.tree.hook";
import { usePlayerFileSelect } from "@/hooks/player/file.selection.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import { loadWatch, openNativeLocal, openPlayer } from "@/lib/player/playback.utils";
import { findFolderOfFile, folderFilePaths } from "@/lib/player/player.tree.utils";
import { treeRowIndex } from "@/lib/core/ui/tree.arrow.utils";
import { findRow } from "@/lib/ui/tree.row.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { withFallback } from "@hullperse/hp_utils/attempt";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { settingsAtoms } from "@/store/settings.store";
import { upscaleItems } from "@/store/upscale.store";
import type { FolderNode } from "@/types/torrent/torrent";
import { createSimpleCell } from "@hullperse/hp_utils/shared";

export function useFolderView({
  node,
  searchQuery,
  disabledExtensions,
  depth,
  hideRoot,
  scrollRef,
}: {
  node: FolderNode;
  searchQuery: string;
  disabledExtensions: Set<string> | undefined;
  depth: number;
  hideRoot: boolean | undefined;
  scrollRef: React.RefObject<HTMLDivElement | null> | undefined;
}) {
  const showTrackFiles = useCell(settingsAtoms.showTrackFiles);
  const audioExtensions = useCell(settingsAtoms.audioExtensions);
  const subtitleExtensions = useCell(settingsAtoms.subtitleExtensions);
  const parseTitles = useCell(settingsAtoms.parseTitlesPlayer);
  const { t } = useI18n();
  const selection = usePlayerFileSelect({ folder: node.path });
  const builtinTitle = useKeybindTitle(t("player.folder.open.iluha.player"), "tree.builtin");
  const externalTitle = useKeybindTitle(t("player.folder.open.media.player"), "tree.external");
  const searchTitle = useKeybindTitle(t("player.folder.search.anilist"), "tree.search");

  const items = useCell(upscaleItems);

  const queueMap = useMemo<Map<string, string>>(() => {
    const m = new Map<string, string>();

    for (const item of items) {
      m.set(item.filePath, item.status);
    }

    return m;
  }, [items]);

  const trackExts = useMemo<Set<string> | undefined>(
    () =>
      showTrackFiles === "hide" || showTrackFiles === "torrent"
        ? new Set([...audioExtensions, ...subtitleExtensions])
        : undefined,
    [showTrackFiles, audioExtensions, subtitleExtensions],
  );

  const { open, toggle, flatItems, treeRows } = useFolderTree({
    node,
    searchQuery,
    disabledExtensions,
    depth,
    hideRoot,
    trackExts,
  });
  const focusAnchor = useMemo<Cell<string | null>>(() => createSimpleCell<string | null>(null), []);
  const localScrollRef = useRef<HTMLDivElement>(null);
  const scrollElementRef = scrollRef ?? localScrollRef;
  const treeRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);

  const openInAppPlayer = useCallback<(path: string) => Promise<void>>(
    async (path: string) => {
      const stored = await withFallback(loadWatch(path), null);
      const folder = findFolderOfFile(node, path);
      const paths = folder ? folderFilePaths(folder) : [];
      const index = paths.indexOf(path);
      const resume = stored && stored.position > 0 ? stored.position : undefined;
      await openPlayer(
        paths.length > 0 ? paths : [path],
        resume,
        Math.max(index, 0),
        folder ? { kind: "folder", root: folder.path, anchor: path } : undefined,
        stored,
      ).catch((error: unknown) => {
        showError(t("player.folder.open.failed.player"), formatErrorDetail(error));
      });
    },
    [node, t],
  );

  const openNativePreview = useCallback<(path: string) => Promise<void>>(
    (path) => {
      const folder = findFolderOfFile(node, path);
      return openNativeLocal(path, folder ? folderFilePaths(folder) : undefined);
    },
    [node],
  );

  const virtualizer = useVirtualizer({
    count: flatItems.length,
    getScrollElement: () => scrollElementRef.current,
    estimateSize: () => FOLDER_ROW_HEIGHT,
    overscan: 20,
  });

  const focusRow = (path: string) => {
    const element = findRow(treeRef.current, path);
    const scroll = scrollElementRef.current;

    if (element && (!scroll || !scroll.contains(element))) {
      pendingFocus.current = null;
      element.focus();

      return;
    }

    const rowIndex = treeRowIndex(treeRows, path);

    if (rowIndex === undefined) return;

    const index = rowIndex - (treeRows.length - flatItems.length);

    if (index < 0) return;

    const top = index * FOLDER_ROW_HEIGHT;
    const viewportTop = scroll?.scrollTop ?? 0;
    const height = virtualizer.scrollRect?.height ?? scroll?.clientHeight ?? 0;
    const outsideViewport = top < viewportTop || top + FOLDER_ROW_HEIGHT > viewportTop + height;

    if (element) {
      pendingFocus.current = null;
      element.focus({ preventScroll: true });
    } else {
      pendingFocus.current = path;
    }

    if (!element || outsideViewport) virtualizer.scrollToIndex(index);
  };

  return {
    audioExtensions,
    subtitleExtensions,
    parseTitles,
    t,
    selection,
    builtinTitle,
    externalTitle,
    searchTitle,
    queueMap,
    open,
    toggle,
    flatItems,
    treeRows,
    focusAnchor,
    scrollElementRef,
    treeRef,
    pendingFocus,
    openInAppPlayer,
    openNativePreview,
    virtualizer,
    focusRow,
  };
}
