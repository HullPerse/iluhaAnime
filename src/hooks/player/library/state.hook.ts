import { useMemo, useState } from "react";

import { PLAYER_FILE_SEARCH_DELAY_MS } from "@/config/player/playlist.config";
import { NO_TORRENTS } from "@/config/system/common.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useDebouncedValue } from "@/hooks/pacer.hook";
import { usePlayerDrag } from "@/hooks/player/drag.hook";
import { usePlayerFileSearch } from "@/hooks/player/file.search.hook";
import { usePlayerFolders } from "@/hooks/player/library.folders.hook";
import { useSearchField } from "@/hooks/search/field.hook";
import { useTorrents } from "@/hooks/torrent/queries.hook";
import { shouldIgnoreHotkeys } from "@/lib/core/hotkeys/filter.hotkeys.utils";
import { filterTreeHidden } from "@/lib/core/ui/visibility.utils";
import { filterTreeByPaths } from "@/lib/player/player.tree.utils";
import { focusMainSearch } from "@/lib/ui/focus.hotkeys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { categoryAtoms } from "@/store/category.store";
import { settingsAtoms } from "@/store/settings.store";
import type { FolderNode, TorrentInfo } from "@/types/torrent/torrent";
import type { PlayerRouteAction } from "@/types/ui/player";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";

const ROUTE_KEYBINDS: ResolvedHotkeyDef<PlayerRouteAction>[] = [
  { id: "toggleQueue", chord: "KeyQ", repeat: "once", keybindId: "player.toggle.queue" },
];

export function usePlayerLibraryState() {
  const { t } = useI18n();
  const [openingFile, setOpeningFile] = useState<boolean>(false);
  const { data } = useTorrents();
  const torrents = data ?? NO_TORRENTS;
  const { activeScan, folderTrees, openFolder, removeFolder, savedFolderPaths, scanProgress } =
    usePlayerFolders();
  const [search, setSearch] = useState<string>("");
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const videoExtensions = useCell(settingsAtoms.videoExtensions);
  const hiddenPlayerFolders = useCell(settingsAtoms.hiddenPlayerFolders);
  const hiddenPlayerTorrents = useCell(settingsAtoms.hiddenPlayerTorrents);
  const hiddenTorrentHashes = useMemo<Set<string>>(
    () => new Set(hiddenPlayerTorrents),
    [hiddenPlayerTorrents],
  );
  const savedFolderPathSet = useMemo<Set<string>>(
    () => new Set(savedFolderPaths),
    [savedFolderPaths],
  );

  const [pendingDeleteCategory, setPendDeleteCat] = useState<string | null>(null);
  const drag = usePlayerDrag();
  const [showHiddenItems, setShowHiddenItems] = useState<boolean>(false);
  const [queueOpen, setQueueOpen] = useState<boolean>(true);
  const [debouncedSearch] = useDebouncedValue(search.trim(), { wait: PLAYER_FILE_SEARCH_DELAY_MS });

  useResolvedHotkeys<"focus-main">(
    [{ id: "focus-main", chord: "ctrl+KeyK", repeat: "once", keybindId: "focus.main" }],
    {
      onAction: () => focusMainSearch(),
    },
  );

  useResolvedHotkeys<PlayerRouteAction>(ROUTE_KEYBINDS, {
    ignore: (event) => shouldIgnoreHotkeys(event.target),
    onAction: (action) => {
      if (action === "toggleQueue") setQueueOpen((value) => !value);
    },
  });

  const searchResults = usePlayerFileSearch(debouncedSearch, videoExtensions);

  const allCategoryEntries = useCell(categoryAtoms.entries);
  const categorizedPaths = useMemo<Set<string>>(() => {
    const paths = new Set<string>();

    for (const list of Object.values(allCategoryEntries)) {
      for (const e of list) {
        if (e.type === "folder" && e.folderPath) paths.add(e.folderPath);
      }
    }

    return paths;
  }, [allCategoryEntries]);
  const categorizedHashes = useMemo<Set<string>>(() => {
    const hashes = new Set<string>();

    for (const list of Object.values(allCategoryEntries)) {
      for (const e of list) {
        if (e.type === "torrent" && e.infoHash) hashes.add(e.infoHash);
      }
    }

    return hashes;
  }, [allCategoryEntries]);

  const visibleFolderTrees = useMemo<FolderNode[]>(
    () =>
      folderTrees
        .map((tree) => filterTreeHidden(tree, hiddenPlayerFolders))
        .filter((tree): tree is FolderNode => tree !== null),
    [folderTrees, hiddenPlayerFolders],
  );

  const field = useSearchField({
    scope: "player",
    query: search,
    setQuery: setSearch,
    extraValues: searchResults.map((result) => ({ kind: "local", value: result.name })),
  });

  const displayTrees = useMemo<FolderNode[]>(() => {
    let trees = visibleFolderTrees;

    if (debouncedSearch) {
      const matchingPaths = new Set(searchResults.map((r) => r.path));
      trees = trees
        .map((t) => filterTreeByPaths(t, matchingPaths))
        .filter((t): t is FolderNode => t !== null);
    }

    return trees.filter((t) => !categorizedPaths.has(t.path));
  }, [visibleFolderTrees, searchResults, debouncedSearch, categorizedPaths]);

  const filteredTorrents = useMemo<TorrentInfo[]>(
    () =>
      torrents.filter(
        (t) => !categorizedHashes.has(t.info_hash) && !hiddenTorrentHashes.has(t.info_hash),
      ),
    [torrents, categorizedHashes, hiddenTorrentHashes],
  );

  const categoryTorrents = useMemo<TorrentInfo[]>(
    () => torrents.filter((t) => !hiddenTorrentHashes.has(t.info_hash)),
    [torrents, hiddenTorrentHashes],
  );

  return {
    t,
    openingFile,
    setOpeningFile,
    torrents,
    activeScan,
    folderTrees,
    openFolder,
    removeFolder,
    savedFolderPaths,
    scanProgress,
    search,
    setSearch,
    expanded,
    setExpanded,
    videoExtensions,
    hiddenPlayerFolders,
    hiddenPlayerTorrents,
    savedFolderPathSet,
    pendingDeleteCategory,
    setPendDeleteCat,
    drag,
    showHiddenItems,
    setShowHiddenItems,
    queueOpen,
    setQueueOpen,
    visibleFolderTrees,
    field,
    displayTrees,
    filteredTorrents,
    categoryTorrents,
  };
}
