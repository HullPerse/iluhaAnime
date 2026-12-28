import { cn } from "cn";
import type { ReactNode } from "react";

export function StatePanel({
  icon,
  title,
  description,
  action,
  alert = false,
  framed = true,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  alert?: boolean;
  framed?: boolean;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-2 p-6 text-center",
        framed && "windows95-border bg-primary",
        className,
      )}
      role={alert ? "alert" : "status"}
    >
      {icon}
      <span className="windows95-text text-sm font-bold">{title}</span>
      {description ? (
        <span className="text-hint windows95-text max-h-40 max-w-xl overflow-y-auto text-center break-words whitespace-pre-wrap">
          {description}
        </span>
      ) : null}
      {action}
    </section>
  );
}
