import type { TorrentFileInfo, TorrentInfo } from "@/types/torrent/torrent";

export interface TorrentRowProps {
  item: TorrentInfo;
  files: TorrentFileInfo[] | undefined;
  filesError?: string;
  isExpanded: boolean;
  selected: boolean;
  busy: boolean;
  queueIndex: number;
  queueTotal: number;
  queueEnabled: boolean;
  onMoveQueue: (id: number, delta: -1 | 1) => void;
  onToggleExpand: (id: number) => void;
  onSelectChange: (id: number, selected: boolean) => void;
}
