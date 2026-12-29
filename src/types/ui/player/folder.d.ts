import type { RefObject } from "react";

import type { TreeRow } from "@/types/core/tree.arrow";
import type { FolderNode } from "@/types/torrent/torrent";

export interface FolderFocusOptions {
  node: FolderNode;
  treeRows: TreeRow[];
  focusRow: (path: string) => void;
  pendingFocus: RefObject<string | null>;
  treeRef: RefObject<HTMLDivElement | null>;
  toggle: (path: string) => void;
}

export type TreeKeyAction =
  | "treeCollapse"
  | "treeExpand"
  | "treeUp"
  | "treeDown"
  | "treeActivate"
  | "rowExternal"
  | "rowBuiltin"
  | "rowSearch"
  | "rowUpscale"
  | "rowReveal";
