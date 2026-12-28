import type { StreamOpen } from "@/types/player/video.player";

export interface PlayerPresenceInput {
  stream: StreamOpen | null;
  path: string;
  hasFile: boolean;
  paused: boolean;
  eofReached: boolean;
  duration: number;
  timePos: number;
  parseTitles: boolean;
}

export interface PlayerCard {
  details: string;
  state?: string;
  buttonLabel: string;
  buttonUrl: string;
}
