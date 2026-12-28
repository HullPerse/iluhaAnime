import type { TorrentTreeKeyAction } from "@/types/ui/file.torrent";
import type { FocusEvent as ReactFocusEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, useState, useCallback, useEffect, useMemo } from "react";

import { TORRENT_LIST_MAX_HEIGHT } from "@/config/torrent/torrents.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { usePlayerFileSelect } from "@/hooks/player/file.selection.hook";
import FileSelection from "@/routes/components/player/file.selection.player";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";
import { activateTreeRow, findRow, rowElement, runRowAction } from "@/lib/ui/tree.row.utils";
import { mediaFileExtension } from "@hullperse/hp_utils/media/parse";
import { resolveTreeArrow, resolveTreeMove } from "@/lib/core/ui/tree.arrow.utils";
import type { TreeRow } from "@/types/core/tree.arrow";
import { useCell } from "@hullperse/hp_utils/react";
import {
  applyFolderSelection,
  buildTorrentTree,
  flattenTorrentTree,
} from "@/lib/torrent/torrent.tree.utils";
import { TorrentFileRow } from "@/routes/components/torrent/rows/file.rows";
import { FolderRow } from "@/routes/components/torrent/rows/folder.rows";
import { settingsAtoms } from "@/store/settings.store";
import { upscaleItems } from "@/store/upscale.store";
import { setVimCount, vimAtoms } from "@/store/vim.store";
import type {
  FilePriority,
  TorrentFileInfo,
  TorrentTreeFile,
  TorrTreeFileWithPath,
} from "@/types/torrent/torrent";

const TORRENT_TREE_KEYBINDS: ResolvedHotkeyDef<TorrentTreeKeyAction>[] = [
  { id: "treeCollapse", chord: "ArrowLeft", repeat: "hold", keybindId: "tree.collapse" },
  { id: "treeExpand", chord: "ArrowRight", repeat: "hold", keybindId: "tree.expand" },
  { id: "treeUp", chord: "ArrowUp", repeat: "hold", keybindId: "tree.move.up" },
  { id: "treeDown", chord: "ArrowDown", repeat: "hold", keybindId: "tree.move.down" },
  { id: "treeUp", chord: "KeyK", repeat: "hold", keybindId: "tree.move.up" },
  { id: "treeDown", chord: "KeyJ", repeat: "hold", keybindId: "tree.move.down" },
  { id: "treeActivate", chord: "Enter", repeat: "once", keybindId: "tree.activate" },
  { id: "rowExternal", chord: "KeyO", repeat: "once", keybindId: "tree.external" },
  { id: "rowBuiltin", chord: "KeyP", repeat: "once", keybindId: "tree.builtin" },
  { id: "rowSearch", chord: "KeyS", repeat: "once", keybindId: "tree.search" },
  { id: "rowUpscale", chord: "KeyE", repeat: "once", keybindId: "tree.upscale" },
  { id: "rowReveal", chord: "KeyR", repeat: "once", keybindId: "tree.reveal" },
];

const TORR_FILE_ACT_BY_KEY: Partial<Record<TorrentTreeKeyAction, string>> = {
  rowExternal: "external",
  rowBuiltin: "builtin",
  rowUpscale: "upscale",
  rowReveal: "reveal",
};

function TorrentFilesSection({
  id,
  infoHash,
  files,
  onToggle,
  type,
  path,
  listHeight,
  onFilePriorityChange,
  onResume,
  extraFiles,
  onUpscaleDone,
  onRedownload,
  onPlay,
  onOpenInApp,
  sequentialFile,
  queuePositions,
}: {
  id: number;
  infoHash?: string;
  files: TorrentFileInfo[];
  type: "torrent" | "player";
  path?: string;
  listHeight?: number;
  sequentialFile?: number | null;
  queuePositions?: Map<number, number>;
  onToggle?: (id: number, indices: number[]) => void;
  onFilePriorityChange?: (id: number, fileIndices: number[], priority: FilePriority) => void;
  onResume?: () => void;
  extraFiles?: { name: string; size: number; fullPath: string }[];
  onUpscaleDone?: () => void;
  onRedownload?: (fileIndex: number) => void;
  onPlay?: (path: string, name: string) => void;
  onOpenInApp?: (fullPath: string) => void;
}) {
  const showTrackFiles = useCell(settingsAtoms.showTrackFiles);
  const selection = usePlayerFileSelect(type === "player" && infoHash ? { id, infoHash } : null);
  const fileOrder = useCell(settingsAtoms.fileOrder);
  const audioExtensions = useCell(settingsAtoms.audioExtensions);
  const subtitleExtensions = useCell(settingsAtoms.subtitleExtensions);

  const items = useCell(upscaleItems);

  const queueMap = useMemo<Map<string, string>>(() => {
    const m = new Map<string, string>();

    for (const item of items) {
      m.set(item.filePath, item.status);
    }

    return m;
  }, [items]);

  const [open, setOpen] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  const { nodes: trees, rootFiles } = useMemo<{
    nodes: import("@/types/torrent/torrent").TorrentTreeNode[];
    rootFiles: TorrentTreeFile[];
  }>(() => buildTorrentTree(files, fileOrder), [files, fileOrder]);

  const toggle = useCallback<(key: string) => void>((key: string) => {
    setOpen((prev) => {
      const next = new Set(prev);

      if (next.has(key)) next.delete(key);
      else next.add(key);

      return next;
    });
  }, []);

  const trackExts = useMemo<Set<string>>(
    () => new Set([...audioExtensions, ...subtitleExtensions]),
    [audioExtensions, subtitleExtensions],
  );

  const fileFilter = useMemo<((f: TorrentTreeFile) => boolean) | undefined>(() => {
    if (type !== "player") return;
    const hideTracks = showTrackFiles === "hide" || showTrackFiles === "folders";

    return (f: TorrentTreeFile) => {
      if (!f.completed || (f.priority === "do_not_download" && !f.exists)) return false;

      if (hideTracks) {
        const ext = mediaFileExtension(f.name);

        if (ext && trackExts.has(ext)) return false;
      }

      return true;
    };
  }, [type, showTrackFiles, trackExts]);

  const flatItems = useMemo<import("@/types/torrent/torrent").Item[]>(() => {
    const items = flattenTorrentTree(trees, open, fileFilter, rootFiles);

    if (extraFiles && type === "player") {
      for (const file of extraFiles) {
        const extraIndex = -(2000 + items.length);
        const extraFile: TorrTreeFileWithPath = {
          index: extraIndex,
          name: file.name,
          displayName: file.name,
          size: file.size,
          progress_bytes: file.size,
          on_disk_bytes: file.size,
          completed: true,
          selected: false,
          priority: "normal",
          exists: true,
          fullPath: file.fullPath,
        };
        items.push({ kind: "file", file: extraFile, depth: 0 });
      }
    }

    return items;
  }, [trees, open, fileFilter, rootFiles, extraFiles, type]);

  const virtualizer = useVirtualizer({
    count: flatItems.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 20,
    overscan: 20,
  });

  const { treeRows, anchorPath, handleToggleFile, handleToggleFolder, handleFocus } = useLogicPart1(
    { flatItems, open, scrollRef, toggle, onFilePriorityChange, id, onResume, onToggle, files },
  );

  return (
    <>
      <renderParts.part1 type={type} infoHash={infoHash} selection={selection} />
      <renderParts.part2
        scrollRef={scrollRef}
        listHeight={listHeight}
        handleFocus={handleFocus}
        virtualizer={virtualizer}
        flatItems={flatItems}
        files={files}
        open={open}
        type={type}
        treeRows={treeRows}
        anchorPath={anchorPath}
        toggle={toggle}
        handleToggleFolder={handleToggleFolder}
        onFilePriorityChange={onFilePriorityChange}
        handleToggleFile={handleToggleFile}
        queueMap={queueMap}
        extraFiles={extraFiles}
        path={path}
        infoHash={infoHash}
        selection={selection}
        onUpscaleDone={onUpscaleDone}
        onPlay={onPlay}
        onOpenInApp={onOpenInApp}
        onRedownload={onRedownload}
        sequentialFile={sequentialFile}
        queuePositions={queuePositions}
      />
    </>
  );
}

export default TorrentFilesSection;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  type,
  infoHash,
  selection,
}: {
  type: "player" | "torrent";
  infoHash: string | undefined;
  selection: {
    row: (file: import("@/types/player/file.selection").Target | null) =>
      | {
          entries: import("@/types/ui/context.menu").ContextMenuEntry[];
          checked: boolean | undefined;
          handleToggle: () => void;
          onClick: (event: React.MouseEvent<HTMLElement, MouseEvent>) => void;
        }
      | undefined;
    requestOne: (file: import("@/types/player/file.selection").Target) => void;
    count: number;
    busy: boolean;
    confirm: import("@/types/player/file.selection").Target[] | null;
    handleRequest: () => void;
    handleClear: () => void;
    handleCancel: () => void;
    handleSubmit: () => void;
  };
}) {
  return type === "player" && infoHash && <FileSelection selection={selection} />;
}

function renderPart2({
  scrollRef,
  listHeight,
  handleFocus,
  virtualizer,
  flatItems,
  files,
  open,
  type,
  treeRows,
  anchorPath,
  toggle,
  handleToggleFolder,
  onFilePriorityChange,
  handleToggleFile,
  queueMap,
  extraFiles,
  path,
  infoHash,
  selection,
  onUpscaleDone,
  onPlay,
  onOpenInApp,
  onRedownload,
  sequentialFile,
  queuePositions,
}: {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  listHeight: number | undefined;
  handleFocus: (event: React.FocusEvent<HTMLDivElement, Element>) => void;
  virtualizer: import("../../../../node_modules/@tanstack/react-virtual/dist/esm/index").ReactVirtualizer<
    HTMLDivElement,
    Element,
    import("../../../../node_modules/@tanstack/virtual-core/dist/esm/index").Key
  >;
  flatItems: import("@/types/torrent/torrent").Item[];
  files: import("@/types/torrent/torrent").TorrentFileInfo[];
  open: Set<string>;
  type: "player" | "torrent";
  treeRows: import("@/types/core/tree.arrow").TreeRow[];
  anchorPath: string | null;
  toggle: (key: string) => void;
  handleToggleFolder: (indices: number[], target: boolean) => void;
  onFilePriorityChange:
    | ((
        id: number,
        fileIndices: number[],
        priority: import("@/types/torrent/torrent").FilePriority,
      ) => void)
    | undefined;
  handleToggleFile: (index: number, completed: boolean, selected: boolean) => void;
  queueMap: Map<string, string>;
  extraFiles: { name: string; size: number; fullPath: string }[] | undefined;
  path: string | undefined;
  infoHash: string | undefined;
  selection: {
    row: (file: import("@/types/player/file.selection").Target | null) =>
      | {
          entries: import("@/types/ui/context.menu").ContextMenuEntry[];
          checked: boolean | undefined;
          handleToggle: () => void;
          onClick: (event: React.MouseEvent<HTMLElement, MouseEvent>) => void;
        }
      | undefined;
    requestOne: (file: import("@/types/player/file.selection").Target) => void;
    count: number;
    busy: boolean;
    confirm: import("@/types/player/file.selection").Target[] | null;
    handleRequest: () => void;
    handleClear: () => void;
    handleCancel: () => void;
    handleSubmit: () => void;
  };
  onUpscaleDone: (() => void) | undefined;
  onPlay: ((path: string, name: string) => void) | undefined;
  onOpenInApp: ((fullPath: string) => void) | undefined;
  onRedownload: ((fileIndex: number) => void) | undefined;
  sequentialFile: number | null | undefined;
  queuePositions: Map<number, number> | undefined;
}) {
  return (
    <div
      ref={scrollRef}
      data-virtual-list
      data-tree-root
      data-torrent-file-list
      className="windows95-border bg-field h-fit overflow-y-auto py-0.5"
      style={{
        maxHeight: listHeight ?? TORRENT_LIST_MAX_HEIGHT,
        minHeight: listHeight,
      }}
      onFocus={handleFocus}
    >
      <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((vItem) => {
          const item = flatItems[vItem.index];

          if (!item) return null;

          if (item.kind === "folder") {
            const key = item.node.name + item.depth;

            return (
              <FolderRow
                key={`folder-${item.node.name}-${item.depth}-${vItem.index}`}
                node={item.node}
                depth={item.depth}
                virtualStart={vItem.start}
                files={files}
                isOpen={open.has(key)}
                type={type}
                treePath={key}
                rows={treeRows}
                anchorPath={anchorPath}
                onToggleFolder={() => toggle(key)}
                onToggleSelection={handleToggleFolder}
              />
            );
          }

          const { file } = item;

          return (
            <TorrentFileRow
              key={file.index}
              file={file}
              depth={item.depth}
              virtualStart={vItem.start}
              type={type}
              rows={treeRows}
              anchorPath={anchorPath}
              checked={file.selected || file.completed}
              onToggleFile={
                onFilePriorityChange
                  ? () => handleToggleFile(file.index, file.completed, file.selected)
                  : undefined
              }
              queueMap={queueMap}
              extraFiles={extraFiles}
              path={path}
              onDeleteExtraFile={
                type === "player" && infoHash
                  ? (extra) => selection.requestOne({ path: extra.fullPath, name: extra.name })
                  : undefined
              }
              onUpscaleDone={onUpscaleDone}
              onPlay={onPlay}
              onOpenInApp={onOpenInApp}
              onRedownload={onRedownload}
              selection={selection.row({
                path: (file as TorrTreeFileWithPath).fullPath ?? file.name,
                name: file.displayName,
                index: file.index >= 0 ? file.index : undefined,
              })}
              sequential={sequentialFile === file.index}
              queuePosition={queuePositions?.get(file.index)}
            />
          );
        })}
      </div>
    </div>
  );
}

function useLogicPart1({
  flatItems,
  open,
  scrollRef,
  toggle,
  onFilePriorityChange,
  id,
  onResume,
  onToggle,
  files,
}: {
  flatItems: import("@/types/torrent/torrent").Item[];
  open: Set<string>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  toggle: (key: string) => void;
  onFilePriorityChange:
    | ((
        id: number,
        fileIndices: number[],
        priority: import("@/types/torrent/torrent").FilePriority,
      ) => void)
    | undefined;
  id: number;
  onResume: (() => void) | undefined;
  onToggle: ((id: number, indices: number[]) => void) | undefined;
  files: import("@/types/torrent/torrent").TorrentFileInfo[];
}) {
  const treeRows = useMemo<TreeRow[]>(() => {
    const stack: string[] = [];

    return flatItems.map((item, index) => {
      const path = item.kind === "folder" ? item.node.name + item.depth : `file:${item.file.index}`;
      const parent = item.depth === 0 ? "" : (stack[item.depth - 1] ?? "");
      stack[item.depth] = String(index);
      stack.length = item.depth + 1;

      return item.kind === "folder"
        ? {
            path,
            depth: item.depth,
            kind: "folder",
            expanded: open.has(path),
            parent,
          }
        : {
            path,
            depth: item.depth,
            kind: "file",
            expanded: false,
            parent,
          };
    });
  }, [flatItems, open]);

  const [anchorPath, setAnchorPath] = useState<string | null>(null);

  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    const path = pendingFocus.current;

    if (!path) return;
    pendingFocus.current = null;
    findRow(scrollRef.current, path)?.focus();
  }, [open, scrollRef]);

  useResolvedHotkeys<TorrentTreeKeyAction>(TORRENT_TREE_KEYBINDS, {
    ignore: (event) => {
      const row = rowElement(event.target);

      if (!row || !scrollRef.current?.contains(row)) return true;

      return Boolean(row.closest("[data-hotkeys-disabled]"));
    },
    onAction: (action, event) => {
      const row = rowElement(event.target);
      const path = row?.dataset.treePath;

      if (!path) return;

      if (action === "treeActivate" || action === "rowSearch") {
        activateTreeRow(row);

        return;
      }

      if (action === "treeUp" || action === "treeDown") {
        const count = vimAtoms.count.get();
        setVimCount("");
        const step = count === "" ? 1 : Math.max(Number.parseInt(count, 10) || 1, 1);
        const next = resolveTreeMove(treeRows, path, (action === "treeUp" ? -1 : 1) * step);

        if (next) findRow(scrollRef.current, next)?.focus();

        return;
      }

      const torrentFileAction = TORR_FILE_ACT_BY_KEY[action];

      if (torrentFileAction !== undefined) {
        setVimCount("");

        if (row.dataset.treeKind !== "file") return;
        runRowAction(row, torrentFileAction);

        return;
      }

      const result = resolveTreeArrow(treeRows, path, action === "treeCollapse" ? "left" : "right");

      if (!result) return;

      if (result.kind === "focus") {
        findRow(scrollRef.current, result.path)?.focus();

        return;
      }

      pendingFocus.current = result.path;
      toggle(result.path);
    },
  });

  const handleToggleFile = (index: number, completed: boolean, selected: boolean) => {
    if (completed) return;
    onFilePriorityChange?.(id, [index], selected ? "do_not_download" : "normal");

    if (!selected) onResume?.();
  };

  const handleToggleFolder = (indices: number[], target: boolean) => {
    onToggle?.(id, applyFolderSelection(files, indices, target));

    if (target) onResume?.();
  };

  const handleFocus = useCallback<(event: ReactFocusEvent<HTMLDivElement, Element>) => void>(
    (event) => {
      const row = rowElement(event.target);

      if (!row || !scrollRef.current?.contains(row)) return;
      const path = row.dataset.treePath;

      if (path) setAnchorPath(path);
    },
    [scrollRef, setAnchorPath],
  );

  return { treeRows, anchorPath, handleToggleFile, handleToggleFolder, handleFocus };
}
