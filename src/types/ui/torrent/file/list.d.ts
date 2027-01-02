import type { FocusEvent, RefObject } from "react";

import type { usePlayerFileSelect } from "@/hooks/player/file.selection.hook";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { FilePriority, Item, TorrentFileInfo, TorrentTreeFile } from "@/types/torrent/torrent";

type TorrentFileSelection = ReturnType<typeof usePlayerFileSelect>;

export interface TorrentFileListProps {
  scrollRef: RefObject<HTMLDivElement | null>;
  listHeight: number | undefined;
  handleFocus: (event: FocusEvent<HTMLDivElement, Element>) => void;
  flatItems: Item[];
  files: TorrentFileInfo[];
  open: Set<string>;
  type: "player" | "torrent";
  treeRows: TreeRow[];
  anchorPath: string | null;
  toggle: (key: string) => void;
  handleToggleFolder: (indices: number[], target: boolean) => void;
  onFilePriorityChange:
    | ((id: number, fileIndices: number[], priority: FilePriority) => void)
    | undefined;
  handleToggleFile: (index: number, completed: boolean, selected: boolean) => void;
  queueMap: Map<string, string>;
  extraFiles: { name: string; size: number; fullPath: string }[] | undefined;
  path: string | undefined;
  infoHash: string | undefined;
  torrentId: number;
  selection: TorrentFileSelection;
  onUpscaleDone: (() => void) | undefined;
  onPlay: ((path: string, name: string) => void) | undefined;
  onOpenInApp: ((fullPath: string) => void) | undefined;
  onRedownload: ((fileIndex: number) => void) | undefined;
  sequentialFile: number | null | undefined;
  queuePositions: Map<number, number> | undefined;
}

export interface TorrentFileEntryProps {
  file: TorrentTreeFile;
  depth: number;
  virtualStart: number;
  type: "player" | "torrent";
  treeRows: TreeRow[];
  anchorPath: string | null;
  onFilePriorityChange:
    | ((id: number, fileIndices: number[], priority: FilePriority) => void)
    | undefined;
  handleToggleFile: (index: number, completed: boolean, selected: boolean) => void;
  queueMap: Map<string, string>;
  extraFiles: { name: string; size: number; fullPath: string }[] | undefined;
  path: string | undefined;
  infoHash: string | undefined;
  torrentId: number;
  selection: TorrentFileSelection;
  onUpscaleDone: (() => void) | undefined;
  onPlay: ((path: string, name: string) => void) | undefined;
  onOpenInApp: ((fullPath: string) => void) | undefined;
  onRedownload: ((fileIndex: number) => void) | undefined;
  sequentialFile: number | null | undefined;
  queuePositions: Map<number, number> | undefined;
}
