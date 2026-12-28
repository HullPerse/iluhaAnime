import { useDroppable } from "@dnd-kit/core";
import { cn } from "cn";
import type { ReactNode } from "react";

function ChronologyDrop({
  id,
  className,
  disabled,
  children,
}: {
  id: string;
  className: string;
  disabled: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled });

  return (
    <div ref={setNodeRef} className={cn(className, isOver && "chronology-drop-active")}>
      {children}
    </div>
  );
}

export default ChronologyDrop;
