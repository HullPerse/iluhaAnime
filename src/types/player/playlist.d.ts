import type { PlaylistEntry } from "@/types/player/playback";

export interface PlaylistState {
  entries: PlaylistEntry[];
}

export type PlaylistChange =
  | { id: number; kind: "remove"; index: number }
  | { id: number; kind: "move"; from: number; to: number };
