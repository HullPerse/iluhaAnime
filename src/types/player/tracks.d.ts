import type { MpvTrack, StreamOpen, TrackSeed } from "@/types/player/video.player";

export interface PlayerTracksState {
  tracks: MpvTrack[];
  seed: TrackSeed | null;
  path: string;
  session: StreamOpen | null;
}

export interface PlayerTrackChange {
  kind: "audio" | "sub";
  id: number | "no";
  identity: string | undefined;
}
