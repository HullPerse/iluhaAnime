import { useCallback, useMemo, useState } from "react";

import { flattenTree } from "@/lib/player/player.tree.utils";
import type { TreeRow } from "@/types/core/tree.arrow";
import type { FolderNode } from "@/types/torrent/torrent";

export function useFolderTree({
  node,
  searchQuery,
  disabledExtensions,
  depth,
  hideRoot,
  trackExts,
}: {
  node: FolderNode;
  searchQuery: string;
  disabledExtensions?: Set<string>;
  depth: number;
  hideRoot?: boolean;
  trackExts?: Set<string>;
}) {
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(node.children.length > 0 ? [node.path] : []),
  );
  const toggle = useCallback<(path: string) => void>((path: string) => {
    setOpen((previous) => {
      const next = new Set(previous);

      if (next.has(path)) next.delete(path);
      else next.add(path);

      return next;
    });
  }, []);

  const flatItems = useMemo<import("@/types/player/player.tree").PlayerTreeItem[]>(
    () => flattenTree(node, open, searchQuery, disabledExtensions, depth, trackExts),
    [node, open, searchQuery, disabledExtensions, depth, trackExts],
  );

  const treeRows = useMemo<TreeRow[]>(() => {
    const header: TreeRow[] =
      !hideRoot || depth > 0
        ? [{ path: node.path, depth, kind: "folder", expanded: open.has(node.path) }]
        : [];

    return [
      ...header,
      ...flatItems.map<TreeRow>((item) =>
        item.kind === "folder"
          ? {
              path: item.node.path,
              depth: item.depth,
              kind: "folder",
              expanded: open.has(item.node.path),
            }
          : {
              path: item.file.path,
              depth: item.depth,
              kind: "file",
              expanded: false,
            },
      ),
    ];
  }, [depth, flatItems, hideRoot, node.path, open]);

  return { open, toggle, flatItems, treeRows };
}
