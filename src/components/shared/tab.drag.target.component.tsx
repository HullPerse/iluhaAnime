import { useCallback } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { ReactNode } from "react";
import { cn } from "cn";

export function TabDragTarget({
  id,
  enabled,
  children,
}: {
  id: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const drag = useDraggable({ id, disabled: !enabled });
  const drop = useDroppable({ id, disabled: !enabled });

  const handleref = useCallback<(node: HTMLDivElement | null) => void>(
    (node) => {
      drag.setNodeRef(node);
      drop.setNodeRef(node);
    },
    [drag, drop],
  );

  return (
    <div
      ref={handleref}
      className={cn(
        "shrink-0",
        drag.isDragging && "opacity-40",
        drop.isOver && !drag.isDragging && "outline-highlight outline-1",
      )}
      {...drag.listeners}
    >
      {children}
    </div>
  );
}
