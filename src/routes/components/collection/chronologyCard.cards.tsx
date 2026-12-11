import { useDraggable } from "@dnd-kit/core";
import { cn } from "cn";
import { useState } from "react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

/** Makes the whole poster a drag handle and a keyboard-selectable card. */
export default function ChronologyCard({
  id,
  title,
  poster,
  locked,
  inBank,
  selected,
  onSelect,
}: {
  id: number;
  title: string;
  poster?: string;
  locked: boolean;
  inBank: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const [failedPoster, setFailedPoster] = useState<string>();
  const { attributes, listeners, isDragging, transform, setNodeRef } = useDraggable({
    id,
    disabled: locked,
  });

  return (
    <Button
      ref={setNodeRef}
      variant="bare"
      size="none"
      className={cn(
        "chronology-card",
        inBank && "chronology-afisha",
        isDragging && "chronology-dragging"
      )}
      disabled={locked}
      style={
        transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined
      }
      onClick={onSelect}
      {...attributes}
      {...listeners}
      aria-pressed={selected}
      aria-label={locked ? title : t("collection.game.chronology.drag", { title })}
    >
      {poster && poster !== failedPoster ? (
        <img
          className="chronology-poster"
          src={poster}
          alt=""
          draggable={false}
          onError={() => setFailedPoster(poster)}
        />
      ) : (
        <span className="chronology-poster chronology-poster-placeholder" aria-hidden />
      )}
      <span className="chronology-card-title">{title}</span>
    </Button>
  );
}
