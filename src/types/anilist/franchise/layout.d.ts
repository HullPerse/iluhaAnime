import type { Simulation } from "d3-force";
import type { Dispatch, SetStateAction } from "react";

import type {
  CollapsedGraph,
  DragState,
  FranchiseNodePosition,
  SimNode,
} from "@/types/anilist/anilist";

export type FranchiseLayoutOpts = {
  totalNodes: number;
  expanded: boolean;
  listView: boolean;
  resetKey: number;
  collapsed: CollapsedGraph | null;
  containerWidth: number;
  animeId: number;
  relationMap: Map<number, string>;
  mainlineIds: Set<number>;
  applyPositions: Dispatch<SetStateAction<Map<number, FranchiseNodePosition>>>;
  simRef: { current: Simulation<SimNode, undefined> | null };
  positionsRef: { current: Map<number, FranchiseNodePosition> };
  dragMovedRef: { current: boolean };
  setDragging: Dispatch<SetStateAction<DragState | null>>;
};
