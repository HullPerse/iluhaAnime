export interface PendingTorrentInfo {
  id: number;
  name: string;
  files: { index: number; name: string; size: number }[];
  conflicting_files: string[];
  has_common_folder: boolean;
}
