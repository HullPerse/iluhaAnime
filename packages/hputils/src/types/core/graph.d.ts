export interface Subscribers {
  listeners: Set<{ fn: () => void; order: number }>;
  nextOrder: number;
}

export interface Observation {
  subs: Subscribers;
  end: number;
}

export interface BaseRec {
  version: number;
  subs: Subscribers;
  rev: Set<DerivedRec>;
  observed: boolean;
  onObserved?: Subscribers;
  onUnobserved?: Subscribers;
}

export interface CellRec extends BaseRec {
  kind: "cell";
  get: () => unknown;
}

export interface DerivedRec extends BaseRec {
  kind: "derived";
  deps: NodeRec[];
  compute: (args: unknown[]) => unknown;
  dynamic: boolean;
  tracking?: Map<NodeRec, number>;
  state: "clean" | "pending" | "dirty";
  checked: number;
  cursor: number;
  resolving: boolean;
  stale: boolean;
  failed: boolean;
  cached: unknown;
  published: unknown;
  hasValue: boolean;
  depVersions: number[];
  scratch: unknown[];
}

export type NodeRec = CellRec | DerivedRec;
