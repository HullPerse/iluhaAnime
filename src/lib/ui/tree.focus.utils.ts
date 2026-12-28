import { resolveTreeMove, treeRowIndex } from "@/lib/core/ui/tree.arrow.utils";
import type { TreeRow } from "@/types/core/tree.arrow";
import { setVimCount, vimAtoms } from "@/store/vim.store";

export const moveRingFocus = (
  treeRows: TreeRow[],
  focusRow: (path: string) => void,
  nodePath: string,
  path: string,
  direction: -1 | 1,
): void => {
  if (path === nodePath && treeRowIndex(treeRows, path) === undefined) {
    if (direction > 0) {
      const first = treeRows[0];

      if (first) focusRow(first.path);
    }

    return;
  }

  const count = vimAtoms.count.get();

  if (count) setVimCount("");
  const step = count === "" ? 1 : Math.max(Number.parseInt(count, 10) || 1, 1);
  const next = resolveTreeMove(treeRows, path, direction * step);

  if (next && next !== path) focusRow(next);
};
