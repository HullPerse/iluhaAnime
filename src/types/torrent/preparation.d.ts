import type { PickerTorrent } from "@/types/torrent/torrent";

export interface PreparationSource {
  kind: "magnet" | "file";
  value: string;
}

export type PreparationPhase =
  | { phase: "idle" }
  | { phase: "preparing"; token: number }
  | { phase: "pending"; token: number; pending: PickerTorrent }
  | { phase: "confirming"; token: number; pending: PickerTorrent };

export interface PreparationState {
  phase: PreparationPhase;
  queue: PreparationSource[];
  nextToken: number;
}
