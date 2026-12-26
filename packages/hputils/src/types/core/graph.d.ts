export interface BaseRec {
  version: number;
  subs: Set<() => void>;
  rev: Set<DerivedRec>;
}

export interface CellRec extends BaseRec {
  kind: "cell";
  get: () => unknown;
}

export interface DerivedRec extends BaseRec {
  kind: "derived";
  deps: NodeRec[];
  compute: (args: unknown[]) => unknown;
  cached: unknown;
  published: unknown;
  hasValue: boolean;
  depVersions: number[];
  scratch: unknown[];
}

export type NodeRec = CellRec | DerivedRec;
