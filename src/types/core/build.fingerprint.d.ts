export interface FingerprintEntry {
  path: string;
  size: number;
  modifiedMs: number;
}

export interface FingerprintDiff {
  added: string[];
  changed: string[];
  removed: string[];
}
