import { relativeRowNumber } from "@/lib/core/ui/treeArrow.utils";
import type { TreeRow } from "@/types/core/treeArrow";

function TreeRowNumber({
  rows,
  anchorPath,
  rowPath,
}: {
  rows: readonly TreeRow[];
  anchorPath: string | null;
  rowPath: string;
}) {
  const number = relativeRowNumber(rows, anchorPath, rowPath);

  if (!number) return null;

  return (
    <span
      aria-hidden="true"
      data-tree-number
      className={
        number.current
          ? "bg-secondary text-title-text text-2xs w-5 shrink-0 px-0.5 text-right tabular-nums select-none"
          : "text-hint text-2xs w-5 shrink-0 text-right tabular-nums select-none"
      }
    >
      {number.label}
    </span>
  );
}

export default TreeRowNumber;
