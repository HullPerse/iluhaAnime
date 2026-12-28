import { useCell } from "@hullperse/hp_utils/react";
import { cn } from "cn";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { useWindowAsideDocked } from "@/hooks/window/aside.hook";
import { windowAsideHost } from "@/store/window.store";

export function WindowAside({
  id,
  title,
  inlineOnCompact = false,
  dockedClassName,
  children,
}: {
  id: string;
  title: string;
  inlineOnCompact?: boolean;
  dockedClassName?: string;
  children: ReactNode;
}) {
  const host = useCell<HTMLDivElement | null>(windowAsideHost);
  const canDock = useWindowAsideDocked();
  const docked = canDock && host !== null;
  const titleId = `${id}-title`;

  if (!docked && !inlineOnCompact) return null;

  const panel = (
    <aside
      id={id}
      aria-labelledby={titleId}
      className={cn(
        "windows95-active-border bg-primary text-text flex min-h-0 min-w-0 flex-col",
        docked && "absolute top-0 left-full ml-4 w-64",
        docked && dockedClassName,
      )}
    >
      <h2
        id={titleId}
        className="windows95-text shrink-0 border-b-2 border-muted bg-primary px-2 py-1.5 text-xs font-bold"
      >
        {title}
      </h2>
      {children}
    </aside>
  );

  return docked ? host && createPortal(panel, host) : panel;
}
