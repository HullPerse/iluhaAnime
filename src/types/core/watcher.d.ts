import type { FolderScanProgEvent } from "@/types/core/fs";

type FolderChangeKind = "created" | "removed" | "modified";

export interface FolderChange {
  path: string;
  root: string;
  kind: FolderChangeKind;
}

export interface FolderContentChanged {
  roots: string[];
  changes: FolderChange[];
}

export interface IndexedFolderScan {
  paths: string[];
  extensions: string[];
  threads: number;
  signal: AbortSignal;
  onProgress: (progress: FolderScanProgEvent) => void;
  merge?: boolean;
}
