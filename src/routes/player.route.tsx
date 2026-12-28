import type { PlayerRouteAction } from "@/types/ui/player";
import { DndContext, DragOverlay } from "@dnd-kit/core";
import { open } from "@tauri-apps/plugin-dialog";
import { EyeOff, FileVideo, Search, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import * as z from "zod/mini";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { ConfirmDialog } from "@/components/shared/confirm.component";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { NO_TORRENTS } from "@/config/system/common.config";
import {
  PLAYER_FILE_SEARCH_DELAY_MS,
  PLAYLIST_FILE_EXTENSIONS,
} from "@/config/player/playlist.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";
import { useI18n } from "@/hooks/i18n.hook";
import { useDebouncedValue } from "@/hooks/pacer.hook";
import { playerDropCollision, usePlayerDrag } from "@/hooks/player/drag.hook";
import { usePlayerFileSearch } from "@/hooks/player/file.search.hook";
import { isString } from "@hullperse/hp_utils/is";
import { usePlayerFolders } from "@/hooks/player/library.folders.hook";
import { useWatchPlayerFolders } from "@/hooks/player/watch.folders.hook";
import { useSearchField } from "@/hooks/search/field.hook";
import { useTorrentFilesMap } from "@/hooks/torrent/file.queries.hook";
import { useTorrents } from "@/hooks/torrent/queries.hook";
import { shouldIgnoreHotkeys } from "@/lib/core/hotkeys/filter.hotkeys.utils";
import { focusMainSearch } from "@/lib/ui/focus.hotkeys.utils";
import { filterTreeByPaths } from "@/lib/player/player.tree.utils";
import { loadWatch, openPlayer } from "@/lib/player/playback.utils";
import { filterTreeHidden } from "@/lib/core/ui/visibility.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { playerVisibility } from "@/lib/player/player.visibility.utils";
import { isCurrentDownload } from "@/lib/torrent/torrent.common.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt, attemptRetry } from "@hullperse/hp_utils/attempt";
import { invokeTyped } from "@/lib/core/system/invoke.utils";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { unwrapOr } from "@hullperse/hp_utils/result";
import { parseValue } from "@/lib/core/persistence/schema.utils";
import { addCategory, categoryAtoms, removeCategory } from "@/store/category.store";
import { settingsAtoms } from "@/store/settings.store";
import type { FFMPEGStatus } from "@/types/ui/settings";
import type { FolderNode } from "@/types/torrent/torrent";

import CategoryView from "@/routes/components/player/category.player";
import { DraggableFolder } from "@/routes/components/player/draggable/folder.draggable";
import { DragOverlayItem } from "@/routes/components/player/draggable/overlay.draggable";
import { DraggableTorrent } from "@/routes/components/player/draggable/torrent.draggable";
import FFMPEG from "@/routes/components/player/ffmpeg.player";
import QueuePanel from "@/routes/components/player/queue.player";
import OpenUrl from "@/routes/components/player/open.url.player";
import FolderScanProgress from "@/routes/components/player/scan.player";
import MoveTorrent from "@/routes/components/player/move.torrent.player";
import { QueueStrip } from "@/routes/components/player/strip.player";
import PlayerVisibilityModal from "@/routes/components/player/visibility.player";

const FfprobeSchema = z.boolean();

const ROUTE_KEYBINDS: ResolvedHotkeyDef<PlayerRouteAction>[] = [
  { id: "toggleQueue", chord: "KeyQ", repeat: "once", keybindId: "player.toggle.queue" },
];

function PlayerRoute() {
  const {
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
  } = useLogicPart1();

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

  return (
    <DndContext
      sensors={drag.sensors}
      onDragStart={drag.handleDragStart}
      onDragEnd={drag.handleDragEnd}
      collisionDetection={playerDropCollision}
      onDragCancel={drag.handleDragCancel}
    >
      <renderParts.part3
        openFolder={openFolder}
        activeScan={activeScan}
        t={t}
        handleCreateCategory={handleCreateCategory}
        handleOpenFile={handleOpenFile}
        openingFile={openingFile}
        setShowHiddenItems={setShowHiddenItems}
        ffmpegStatus={ffmpegStatus}
        setFfmpegOverride={setFfmpegOverride}
        scanProgress={scanProgress}
        folderTrees={folderTrees}
        field={field}
        search={search}
        setSearch={setSearch}
        queueOpen={queueOpen}
        setQueueOpen={setQueueOpen}
        categories={categories}
        handleRemoveCategory={handleRemoveCategory}
        visibleFolderTrees={visibleFolderTrees}
        categoryTorrents={categoryTorrents}
        torrentFilesMap={torrentFilesMap}
        displayTrees={displayTrees}
        removeFolder={removeFolder}
        savedFolderPathSet={savedFolderPathSet}
        filteredTorrents={filteredTorrents}
        expanded={expanded}
        torrentPendingIds={torrentPendingIds}
        handleToggleExpanded={handleToggleExpanded}
        pendingDeleteCategory={pendingDeleteCategory}
        setPendDeleteCat={setPendDeleteCat}
        drag={drag}
      />
      <renderParts.part4
        drag={drag}
        showHiddenItems={showHiddenItems}
        hiddenFolderItems={hiddenFolderItems}
        hiddenTorrentItems={hiddenTorrentItems}
        setShowHiddenItems={setShowHiddenItems}
      />
    </DndContext>
  );
}

export default PlayerRoute;

const renderParts = {
  part1: renderPart1,
  part2: renderPart2,
  part3: renderPart3,
  part4: renderPart4,
};

function renderPart1({
  openFolder,
  activeScan,
  t,
  handleCreateCategory,
  handleOpenFile,
  openingFile,
  setShowHiddenItems,
  ffmpegStatus,
  setFfmpegOverride,
  scanProgress,
  folderTrees,
  field,
  search,
  setSearch,
  queueOpen,
  setQueueOpen,
  categories,
  handleRemoveCategory,
  visibleFolderTrees,
  categoryTorrents,
  torrentFilesMap,
  displayTrees,
  removeFolder,
  savedFolderPathSet,
  filteredTorrents,
  expanded,
  torrentPendingIds,
  handleToggleExpanded,
}: {
  openFolder: () => Promise<void>;
  activeScan: import("@/types/player/player").ScanType | null;
  t: ReturnType<typeof useI18n>["t"];
  handleCreateCategory: () => void;
  handleOpenFile: () => Promise<void>;
  openingFile: boolean;
  setShowHiddenItems: React.Dispatch<React.SetStateAction<boolean>>;
  ffmpegStatus: import("@/types/ui/settings").FFMPEGStatus;
  setFfmpegOverride: React.Dispatch<
    React.SetStateAction<import("@/types/ui/settings").FFMPEGStatus | null>
  >;
  scanProgress: import("@/types/player/player").ScanType | null;
  folderTrees: import("@/types/torrent/torrent").FolderNode[];
  field: import("@/types/search/search").SearchField;
  search: string;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  queueOpen: boolean;
  setQueueOpen: React.Dispatch<React.SetStateAction<boolean>>;
  categories: import("@/types/core/category").Category[];
  handleRemoveCategory: (id: string) => void;
  visibleFolderTrees: import("@/types/torrent/torrent").FolderNode[];
  categoryTorrents: import("@/types/torrent/torrent").TorrentInfo[];
  torrentFilesMap: Record<number, import("@/types/torrent/torrent").TorrentFileInfo[] | undefined>;
  displayTrees: import("@/types/torrent/torrent").FolderNode[];
  removeFolder: (path: string) => void;
  savedFolderPathSet: Set<string>;
  filteredTorrents: import("@/types/torrent/torrent").TorrentInfo[];
  expanded: Set<number>;
  torrentPendingIds: Set<number>;
  handleToggleExpanded: (id: number) => void;
}) {
  return (
    <>
      <section className="ui-toolbar ui-panel w-full">
        <Button onClick={openFolder} disabled={activeScan !== null}>
          <ImageComponent src="/images/w2k_folder_closed.ico" alt="" className="size-4" />
          {t("player.route.add.folder")}
        </Button>{" "}
        <Button onClick={handleCreateCategory}>
          <ImageComponent src="/images/w2k_folder_closed.ico" alt="" className="size-4" />
          {t("player.route.create.category")}
        </Button>
        <Button onClick={handleOpenFile} loading={openingFile}>
          <FileVideo className="size-4" />
          {t("player.route.open.file")}
        </Button>
        <OpenUrl />
        <Button
          size="icon"
          hint={t("player.visibility.manage")}
          onClick={() => setShowHiddenItems(true)}
          className="size-6"
        >
          <EyeOff className="size-3" />
        </Button>
      </section>

      {activeScan !== null && <FolderScanProgress scan={activeScan} />}

      <section className="ui-toolbar ui-panel w-full">
        <FFMPEG status={ffmpegStatus} setStatus={setFfmpegOverride} />
        <span className="text-hint ml-auto text-xs">v9.0</span>
      </section>

      {scanProgress === null && folderTrees.length > 0 && (
        <section className="ui-panel p-1">
          <div className="flex items-center gap-1">
            <Search className="text-hint size-4" />
            <InlineAutoInput
              className="font-bold"
              placeholder={t("player.route.search.folders")}
              data-main-search
              {...field.inputProps}
            />
            {search && (
              <Button
                size="icon"
                className="h-5 w-5"
                hint={t("player.route.search.clear")}
                onClick={() => setSearch("")}
              >
                <X />
              </Button>
            )}
          </div>
        </section>
      )}

      <QueuePanel open={queueOpen} onToggle={() => setQueueOpen((value) => !value)} />

      {categories.length > 0 && (
        <section className="windows95-text flex w-full flex-col gap-2">
          {[...categories]
            .sort((a, b) => a.order - b.order)
            .map((cat) => (
              <CategoryView
                key={cat.id}
                categoryId={cat.id}
                onRemoveCategory={handleRemoveCategory}
                folderTrees={visibleFolderTrees}
                torrents={categoryTorrents}
                torrentFilesMap={torrentFilesMap}
                onHideFolder={playerVisibility.hidePlayerFolder}
                onHideTorrent={playerVisibility.hidePlayerTorrent}
              />
            ))}
        </section>
      )}

      {scanProgress === null && displayTrees.length > 0 && (
        <section className="windows95-text flex w-full flex-col gap-2">
          {displayTrees.map((tree) => (
            <DraggableFolder
              key={tree.path}
              tree={tree}
              onRemove={removeFolder}
              onHide={playerVisibility.hidePlayerFolder}
              canDropTorrent={savedFolderPathSet.has(tree.path)}
            />
          ))}
        </section>
      )}

      {scanProgress === null &&
        filteredTorrents.map((item) => (
          <DraggableTorrent
            key={item.id}
            item={item}
            files={torrentFilesMap[item.id]}
            isExpanded={expanded.has(item.id)}
            torrentLoading={torrentPendingIds.has(item.id)}
            onToggleExpand={handleToggleExpanded}
            onHide={playerVisibility.hidePlayerTorrent}
          />
        ))}
      <QueueStrip />
    </>
  );
}

function renderPart2({
  pendingDeleteCategory,
  t,
  setPendDeleteCat,
}: {
  pendingDeleteCategory: string | null;
  t: ReturnType<typeof useI18n>["t"];
  setPendDeleteCat: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  return (
    pendingDeleteCategory && (
      <ConfirmDialog
        open
        title={t("player.route.delete.category.title")}
        message={t("player.route.delete.category.message")}
        confirmLabel={t("common.delete")}
        variant="destructive"
        onConfirm={() => {
          removeCategory(pendingDeleteCategory);
          setPendDeleteCat(null);
        }}
        onCancel={() => setPendDeleteCat(null)}
        onClose={() => setPendDeleteCat(null)}
      />
    )
  );
}

function renderPart3({
  openFolder,
  activeScan,
  t,
  handleCreateCategory,
  handleOpenFile,
  openingFile,
  setShowHiddenItems,
  ffmpegStatus,
  setFfmpegOverride,
  scanProgress,
  folderTrees,
  field,
  search,
  setSearch,
  queueOpen,
  setQueueOpen,
  categories,
  handleRemoveCategory,
  visibleFolderTrees,
  categoryTorrents,
  torrentFilesMap,
  displayTrees,
  removeFolder,
  savedFolderPathSet,
  filteredTorrents,
  expanded,
  torrentPendingIds,
  handleToggleExpanded,
  pendingDeleteCategory,
  setPendDeleteCat,
  drag,
}: {
  openFolder: () => Promise<void>;
  activeScan: import("@/types/player/player").ScanType | null;
  t: ReturnType<typeof useI18n>["t"];
  handleCreateCategory: () => void;
  handleOpenFile: () => Promise<void>;
  openingFile: boolean;
  setShowHiddenItems: React.Dispatch<React.SetStateAction<boolean>>;
  ffmpegStatus: import("@/types/ui/settings").FFMPEGStatus;
  setFfmpegOverride: React.Dispatch<
    React.SetStateAction<import("@/types/ui/settings").FFMPEGStatus | null>
  >;
  scanProgress: import("@/types/player/player").ScanType | null;
  folderTrees: import("@/types/torrent/torrent").FolderNode[];
  field: import("@/types/search/search").SearchField;
  search: string;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  queueOpen: boolean;
  setQueueOpen: React.Dispatch<React.SetStateAction<boolean>>;
  categories: import("@/types/core/category").Category[];
  handleRemoveCategory: (id: string) => void;
  visibleFolderTrees: import("@/types/torrent/torrent").FolderNode[];
  categoryTorrents: import("@/types/torrent/torrent").TorrentInfo[];
  torrentFilesMap: Record<number, import("@/types/torrent/torrent").TorrentFileInfo[] | undefined>;
  displayTrees: import("@/types/torrent/torrent").FolderNode[];
  removeFolder: (path: string) => void;
  savedFolderPathSet: Set<string>;
  filteredTorrents: import("@/types/torrent/torrent").TorrentInfo[];
  expanded: Set<number>;
  torrentPendingIds: Set<number>;
  handleToggleExpanded: (id: number) => void;
  pendingDeleteCategory: string | null;
  setPendDeleteCat: React.Dispatch<React.SetStateAction<string | null>>;
  drag: {
    activeDrag: import("@/types/core/category").CategoryDragData | null;
    sensors: import("../../node_modules/@dnd-kit/core/dist/sensors/types").SensorDescriptor<
      import("../../node_modules/@dnd-kit/core/dist/sensors/types").SensorOptions
    >[];
    handleDragStart: (
      event: import("../../node_modules/@dnd-kit/core/dist/types/events").DragStartEvent,
    ) => void;
    handleDragEnd: (
      event: import("../../node_modules/@dnd-kit/core/dist/types/events").DragEndEvent,
    ) => void;
    handleDragCancel: () => void;
    move: import("@/types/core/category").PlayerTorrentMove | null;
    handleCloseMove: () => void;
  };
}) {
  return (
    <>
      <div className="flex h-full w-full flex-col gap-1 overflow-y-auto">
        <renderParts.part1
          openFolder={openFolder}
          activeScan={activeScan}
          t={t}
          handleCreateCategory={handleCreateCategory}
          handleOpenFile={handleOpenFile}
          openingFile={openingFile}
          setShowHiddenItems={setShowHiddenItems}
          ffmpegStatus={ffmpegStatus}
          setFfmpegOverride={setFfmpegOverride}
          scanProgress={scanProgress}
          folderTrees={folderTrees}
          field={field}
          search={search}
          setSearch={setSearch}
          queueOpen={queueOpen}
          setQueueOpen={setQueueOpen}
          categories={categories}
          handleRemoveCategory={handleRemoveCategory}
          visibleFolderTrees={visibleFolderTrees}
          categoryTorrents={categoryTorrents}
          torrentFilesMap={torrentFilesMap}
          displayTrees={displayTrees}
          removeFolder={removeFolder}
          savedFolderPathSet={savedFolderPathSet}
          filteredTorrents={filteredTorrents}
          expanded={expanded}
          torrentPendingIds={torrentPendingIds}
          handleToggleExpanded={handleToggleExpanded}
        />

        <renderParts.part2
          pendingDeleteCategory={pendingDeleteCategory}
          t={t}
          setPendDeleteCat={setPendDeleteCat}
        />
      </div>

      {drag.activeDrag && (
        <DragOverlay>
          <DragOverlayItem name={drag.activeDrag.name} />
        </DragOverlay>
      )}
    </>
  );
}

function renderPart4({
  drag,
  showHiddenItems,
  hiddenFolderItems,
  hiddenTorrentItems,
  setShowHiddenItems,
}: {
  drag: {
    activeDrag: import("@/types/core/category").CategoryDragData | null;
    sensors: import("../../node_modules/@dnd-kit/core/dist/sensors/types").SensorDescriptor<
      import("../../node_modules/@dnd-kit/core/dist/sensors/types").SensorOptions
    >[];
    handleDragStart: (
      event: import("../../node_modules/@dnd-kit/core/dist/types/events").DragStartEvent,
    ) => void;
    handleDragEnd: (
      event: import("../../node_modules/@dnd-kit/core/dist/types/events").DragEndEvent,
    ) => void;
    handleDragCancel: () => void;
    move: import("@/types/core/category").PlayerTorrentMove | null;
    handleCloseMove: () => void;
  };
  showHiddenItems: boolean;
  hiddenFolderItems: { path: string; name: string }[];
  hiddenTorrentItems: { infoHash: string; name: string }[];
  setShowHiddenItems: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    <>
      {drag.move && <MoveTorrent move={drag.move} onClose={drag.handleCloseMove} />}

      {showHiddenItems && (
        <PlayerVisibilityModal
          folders={hiddenFolderItems}
          torrents={hiddenTorrentItems}
          onUnhideFolder={playerVisibility.unhidePlayerFolder}
          onUnhideTorrent={playerVisibility.unhidePlayerTorrent}
          onClose={() => setShowHiddenItems(false)}
        />
      )}
    </>
  );
}

function useLogicPart1() {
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

  const filteredTorrents = useMemo<import("@/types/torrent/torrent").TorrentInfo[]>(
    () =>
      torrents.filter(
        (t) => !categorizedHashes.has(t.info_hash) && !hiddenTorrentHashes.has(t.info_hash),
      ),
    [torrents, categorizedHashes, hiddenTorrentHashes],
  );

  const categoryTorrents = useMemo<import("@/types/torrent/torrent").TorrentInfo[]>(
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
