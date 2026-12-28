import type { BaseUIEvent } from "@base-ui/react/types";
import type { MouseEvent as ReactMouseEvent } from "react";
import { memo, useMemo } from "react";

import { findSubsequenceRanges, splitByRanges } from "@hullperse/hp_utils/highlight";
import { Button } from "@/components/ui/button.component";

const handlePreventDefault: (
  event: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>,
) => void = (event) => event.preventDefault();

export const SpellCorrectionRow = memo(
  ({
    correction,
    query,
    onApply,
  }: {
    correction: string;
    query: string;
    onApply?: (correction: string) => void;
  }) => {
    const diff = useMemo<import("@hullperse/hp_utils/types").HighlightToken[]>(
      () => splitByRanges(correction, findSubsequenceRanges(correction, query)),
      [correction, query],
    );

    return (
      <Button
        variant="bare"
        size="none"
        onMouseDown={handlePreventDefault}
        onClick={() => onApply?.(correction)}
        className="windows95-text hover:bg-highlight flex w-full min-w-0 items-center gap-1 px-1 py-px text-left font-bold hover:text-white"
      >
        <span className="min-w-0 flex-1 truncate">
          {diff.map((token, index) =>
            token.highlighted ? (
              <span key={index} className="text-highlight">
                {token.text}
              </span>
            ) : (
              <span key={index}>{token.text}</span>
            ),
          )}
        </span>
      </Button>
    );
  },
);
