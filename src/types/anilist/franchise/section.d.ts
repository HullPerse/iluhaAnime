import type { Dispatch, RefObject, SetStateAction } from "react";

import type {
  CollapsedGraph,
  DragState,
  FranchiseNodePosition,
  RelationFilter,
} from "@/types/anilist/anilist";
import type { ScheduledTask } from "@/types/core/shared";

export interface FranchiseSectionOpts {
  animeId: number;
  expanded: boolean;
}

export interface FranchiseDragOptions {
  dragging: DragState | null;
  getScale: () => number;
  dragMovedRef: RefObject<boolean>;
  dragPointRef: RefObject<{ x: number; y: number } | null>;
  dragRafRef: RefObject<ScheduledTask | null>;
  setPositions: Dispatch<SetStateAction<Map<number, FranchiseNodePosition>>>;
  setDragging: Dispatch<SetStateAction<DragState | null>>;
  expanded: boolean;
  listView: boolean;
  positions: Map<number, FranchiseNodePosition>;
  collapsed: CollapsedGraph | null;
  animeId: number;
  zoomedAnimeIdRef: RefObject<number | null>;
  handleFocusCurrent: () => void;
  focusAfterLayoutRef: RefObject<boolean>;
  setExpandedGroups: Dispatch<SetStateAction<Set<RelationFilter>>>;
  onRelated: ((id: number) => void) | undefined;
}
