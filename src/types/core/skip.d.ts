import type { MpvChapter } from "@/types/player/video.player";

export interface ActiveChapter {
  chapter: MpvChapter;
  index: number;
  target: number;
}

export interface SkipTarget {
  target: number;
  nextEpisode: boolean;
}
