import { useDroppable } from "@dnd-kit/core";
import { cn } from "cn";
import { useId, type ComponentProps } from "react";

/** Makes the displayed header of a saved folder a torrent move target. */
export default function SavedFolderDrop({
  path,
  className,
  ...props
}: ComponentProps<"div"> & { path?: string }) {
  const id = useId();
  const { setNodeRef, isOver } = useDroppable({
    id: `saved-folder-${id}`,
    data: { savedFolderPath: path },
    disabled: !path,
  });

  return (
    <div
      {...props}
      ref={setNodeRef}
      className={cn(className, isOver && "bg-highlight text-title-text hover:bg-highlight")}
    />
  );
}
