import type { usePlayerFileSelect } from "@/hooks/player/file.selection.hook";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { TorrentTreeFile } from "@/types/torrent/torrent";

export type FileSelectionRow = ReturnType<ReturnType<typeof usePlayerFileSelect>["row"]>;

export type TorrentFileRowProps = {
  file: TorrentTreeFile;
  depth: number;
  virtualStart: number;
  type: "torrent" | "player";
  rows?: readonly TreeRow[];
  anchorPath?: string | null;
  checked: boolean;
  sequential?: boolean;
  queuePosition?: number;
  onToggleFile?: () => void;
  queueMap: Map<string, string>;
  extraFiles?: { name: string; size: number; fullPath: string }[];
  path?: string;
  onDeleteExtraFile?: (file: { fullPath: string; name: string }) => void;
  onUpscaleDone?: () => void;
  onRedownload?: (fileIndex: number) => void;
  onPlay?: (path: string, name: string) => void;
  onOpenInApp?: (fullPath: string) => void;
  nativeTorrent?: { id: number; infoHash: string };
  selection?: FileSelectionRow;
};
