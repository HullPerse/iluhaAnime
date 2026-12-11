export interface TransitionIntent {
  paused: boolean;
  /** Load epoch captured when the command was issued; local loads reject a stale tag. */
  epoch?: number;
}

export type StreamTransitionSource = "manual" | "eof";
