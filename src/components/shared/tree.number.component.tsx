import { memo, useSyncExternalStore } from "react";
import { isString } from "@hullperse/hp_utils/is";
import type { Readable } from "@hullperse/hp_utils/types";

import { relativeRowNumber } from "@/lib/core/ui/tree.arrow.utils";
import type { TreeRow } from "@/types/core/tree.arrow";

const subscribeStatic = () => () => undefined;

function TreeRowNumber({
  rows,
  anchorPath,
  rowPath,
}: {
  rows: readonly TreeRow[];
  anchorPath: string | null | Readable<string | null>;
  rowPath: string;
}) {
  const anchor = anchorPath && !isString(anchorPath) ? anchorPath : null;
  const snapshot = () => {
    const path = anchor ? anchor.get() : isString(anchorPath) ? anchorPath : null;
    const number = relativeRowNumber(rows, path, rowPath);

    return number ? (number.current ? -number.label : number.label) : 0;
  };

  const label = useSyncExternalStore(anchor?.subscribe ?? subscribeStatic, snapshot, snapshot);

  if (label === 0) return null;

  return (
    <span
      aria-hidden="true"
      data-tree-number
      className={
        label < 0
          ? "bg-secondary text-title-text text-2xs w-5 shrink-0 px-0.5 text-right tabular-nums select-none"
          : "text-hint text-2xs w-5 shrink-0 text-right tabular-nums select-none"
      }
    >
      {Math.abs(label)}
    </span>
  );
}

export default memo(TreeRowNumber);
