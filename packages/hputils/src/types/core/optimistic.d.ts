import type { Cell } from "./signal.d.ts";
import type { OptimisticController } from "../../optimistic/optimistic.controller.ts";

export type OptimisticControllerOptions<Data extends object, Change extends object> = {
  wait: number;
  maxWait?: number;
  isCurrent: () => boolean;
  key: (change: Change) => string;
  apply: (data: Data, change: Change) => Data;
  shouldSend: (data: Data, change: Change) => boolean;
  save: (change: Change) => Promise<Data>;
};

export type OptimisticMutationStatus = {
  pendingKeys: ReadonlySet<string>;
  error: Error | null;
};

export type OptimisticMutationCache<Data extends object> = {
  read: () => Data | undefined;
  cancel: () => void;
  write: (data: Data) => void;
  invalidate: () => void;
};

export type OptimisticMutationController<Change> = {
  readonly status: Cell<OptimisticMutationStatus>;
  change: (change: Change) => void;
  flush: () => void;
  resetError: () => void;
};

export type OptimisticPoolEntry<Data extends object, Change extends object> = {
  controller: OptimisticController<Data, Change>;
  consumers: number;
  removeIfIdle: () => void;
};
