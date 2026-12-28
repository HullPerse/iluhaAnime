import { cn } from "cn";
import { Infinity as InfinityIcon } from "lucide-react";
import type { ReactNode } from "react";

export function InputAmount({
  count,
  isOverMax,
  isUnderMin,
  max,
}: {
  count: number;
  isOverMax: boolean;
  isUnderMin: boolean;
  max: ReactNode | undefined;
}) {
  return (
    <div className="pointer-events-none inline-flex items-center gap-0.5 text-2xs font-bold select-none">
      <span className={cn("text-success", (isOverMax || isUnderMin) && "text-destructive")}>
        {count}
      </span>
      <span className="text-muted">/</span>
      <span className="text-muted">{max ?? <InfinityIcon className="size-2.5" />}</span>
    </div>
  );
}
