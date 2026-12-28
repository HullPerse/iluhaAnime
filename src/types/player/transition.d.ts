export interface TransitionIntent {
  paused: boolean;
  epoch?: number;
}

export type StreamTransSrc = "manual" | "eof";
