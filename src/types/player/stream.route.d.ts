export interface GuardState {
  key: string;
  attempts: number;
  startedAt: number;
  playing: boolean;
  gaveUp: boolean;
  baseProxy: string | null;
  retriedAt: number;
  retrying: boolean;
}

export interface StreamRouteGuard {
  markPlaying: () => void;
  failNow: () => void;
  retryNow: () => void;
}
