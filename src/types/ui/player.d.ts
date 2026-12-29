import type { Dispatch, SetStateAction } from "react";

import type { useI18n } from "@/hooks/i18n.hook";
import type { Category } from "@/types/core/category";
import type { ScanType } from "@/types/player/player";
import type { SearchField } from "@/types/search/search";
import type { FolderNode, TorrentFileInfo, TorrentInfo } from "@/types/torrent/torrent";
import type { FFMPEGStatus } from "@/types/ui/settings";

export type PlayerRouteAction = "toggleQueue";

export interface PlayerFilesProps {
  openFolder: () => Promise<void>;
  activeScan: ScanType | null;
  t: ReturnType<typeof useI18n>["t"];
  handleCreateCategory: () => void;
  handleOpenFile: () => Promise<void>;
  openingFile: boolean;
  setShowHiddenItems: Dispatch<SetStateAction<boolean>>;
  ffmpegStatus: FFMPEGStatus;
  setFfmpegOverride: Dispatch<SetStateAction<FFMPEGStatus | null>>;
  scanProgress: ScanType | null;
  folderTrees: FolderNode[];
  field: SearchField;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  queueOpen: boolean;
  setQueueOpen: Dispatch<SetStateAction<boolean>>;
  categories: Category[];
  handleRemoveCategory: (id: string) => void;
  visibleFolderTrees: FolderNode[];
  categoryTorrents: TorrentInfo[];
  torrentFilesMap: Record<number, TorrentFileInfo[] | undefined>;
  displayTrees: FolderNode[];
  removeFolder: (path: string) => void;
  savedFolderPathSet: Set<string>;
  filteredTorrents: TorrentInfo[];
  expanded: Set<number>;
  torrentPendingIds: Set<number>;
  handleToggleExpanded: (id: number) => void;
}
