export type RemotePriority = "high" | "low";

export type RemoteFetchOutcome = string | null | symbol;

export interface RemoteTask {
  url: string;
  proxy: string | null;
  key: string;
  priority: RemotePriority;
  settle: (path: string | null) => void;
  cancel: () => void;
}

export interface RemoteTaskState extends RemoteTask {
  generation: number;
}

export interface FetchQueueEntry {
  start: () => void;
  cancel: () => void;
}

export interface FetchQueue {
  run: (task: () => Promise<string | null>, key: string) => Promise<string | null>;
  cancelQueued: (keep: ReadonlySet<string> | null) => void;
  reset: () => void;
}
