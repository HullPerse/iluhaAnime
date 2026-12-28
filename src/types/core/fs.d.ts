export interface VideoFileEntry {
  path: string;
  name: string;
  size: number;
}

export interface FolderScanResult {
  path: string;
  entries: VideoFileEntry[];
  skipped: number;
}

export interface FolderScanProgEvent {
  path: string;
  current: number;
  total: number;
  done?: boolean;
}
