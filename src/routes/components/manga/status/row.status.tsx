import { useCallback } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { cn } from "cn";
import { GripVertical } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button.component";

function MangaStatusRow({
  id,
  dragLabel,
  dragDisabled,
  editing,
  plain = false,
  children,
}: {
  id: string;
  dragLabel: string;
  dragDisabled: boolean;
  editing: boolean;
  plain?: boolean;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id,
    disabled: dragDisabled,
  });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id, disabled: dragDisabled });

  const handleref = useCallback<(node: HTMLLIElement | null) => void>(
    (node) => {
      setNodeRef(node);
      setDropRef(node);
    },
    [setNodeRef, setDropRef],
  );

  return (
    <li
      ref={handleref}
      aria-current={editing || undefined}
      className={cn(
        "relative flex items-center gap-1",
        !plain && "windows95-border p-1",
        !plain && (editing ? "bg-secondary text-title-text" : "bg-field"),
        isDragging && "opacity-40",
        isOver && !isDragging && "outline-highlight outline-2 -outline-offset-2",
      )}
    >
      <Button
        variant="bare"
        size="none"
        hint={dragLabel}
        ref={setActivatorNodeRef}
        disabled={dragDisabled}
        className={cn(
          "flex shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing disabled:cursor-default disabled:opacity-50",
          plain ? "text-hint h-4 w-4" : "size-6",
        )}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </Button>
      {children}
    </li>
  );
}

export default MangaStatusRow;
