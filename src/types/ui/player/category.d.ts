import type { Dispatch, RefObject, SetStateAction } from "react";

import type { Category, CategoryEntry } from "@/types/core/category";
import type { FolderNode, TorrentFileInfo, TorrentInfo } from "@/types/torrent/torrent";

export interface CategoryHeaderProps {
  category: Category;
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  categoryId: string;
  handleEditIcon: () => void;
  editing: boolean;
  renameRef: RefObject<HTMLInputElement | null>;
  editName: string;
  handleFinishEdit: () => void;
  setEditing: Dispatch<SetStateAction<boolean>>;
  setEditName: Dispatch<SetStateAction<string>>;
  handleStartEdit: () => void;
  count: number;
  onRemoveCategory: (id: string) => void;
}

export interface CategoryEntriesProps {
  open: boolean;
  visibleEntries: CategoryEntry[];
  expandedEntries: Set<string>;
  savedRoots: Map<string, string>;
  toggleEntry: (entryId: string) => void;
  category: Category;
  folderTrees: FolderNode[];
  torrents: TorrentInfo[];
  torrentFilesMap: Record<number, TorrentFileInfo[] | undefined>;
  onHideFolder?: (path: string) => void;
  onHideTorrent?: (infoHash: string) => void;
  audioExtensionsSet: Set<string>;
}

export interface CategoryBodyProps {
  entry: CategoryEntry;
  tree: FolderNode | undefined;
  torrent: TorrentInfo | undefined;
  torrentFilesMap: Record<number, TorrentFileInfo[] | undefined>;
  onHideFolder?: (path: string) => void;
  audioExtensionsSet: Set<string>;
}

export interface CategoryEntryRowProps {
  entry: CategoryEntry;
  expanded: boolean;
  savedFolder: string | undefined;
  toggleEntry: (entryId: string) => void;
  category: Category;
  folderTrees: FolderNode[];
  torrents: TorrentInfo[];
  torrentFilesMap: Record<number, TorrentFileInfo[] | undefined>;
  onHideFolder?: (path: string) => void;
  onHideTorrent?: (infoHash: string) => void;
  audioExtensionsSet: Set<string>;
}
