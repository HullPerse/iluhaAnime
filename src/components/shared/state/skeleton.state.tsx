import { cn } from "cn";

export function Skeleton({
  rows = 3,
  className,
  rowClassName,
}: {
  rows?: number;
  className?: string;
  rowClassName?: string;
}) {
  return (
    <div aria-hidden className={cn("flex min-h-0 flex-col gap-1 p-1", className)}>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className={cn("windows95-border bg-primary/60 h-6 w-full shrink-0", rowClassName)}
        />
      ))}
    </div>
  );
}
