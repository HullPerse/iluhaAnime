import {
  pointerWithin,
  PointerSensor,
  rectIntersection,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { CollisionDetection, DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import { useCallback, useState } from "react";
import { isString } from "@hullperse/hp_utils/is";

import { addCategoryEntry } from "@/store/category.store";
import type { CategoryDragData, PlayerTorrentMove } from "@/types/core/category";

export const playerDropCollision: CollisionDetection = (args) => {
  const categories = args.droppableContainers.filter((item) => !item.data.current?.savedFolderPath);

  if (args.active.data.current?.type === "torrent") {
    const folders = args.droppableContainers.filter((item) => item.data.current?.savedFolderPath);
    const hits = pointerWithin({ ...args, droppableContainers: folders });

    if (hits.length > 0) return hits;
  }

  return rectIntersection({ ...args, droppableContainers: categories });
};

export function usePlayerDrag() {
  const [activeDrag, setActiveDrag] = useState<CategoryDragData | null>(null);
  const [move, setMove] = useState<PlayerTorrentMove | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const handleDragStart = useCallback<(event: DragStartEvent) => void>((event: DragStartEvent) => {
    const data = event.active.data.current as CategoryDragData | undefined;
    setActiveDrag(data ?? null);
  }, []);

  const handleDragEnd = useCallback<(event: DragEndEvent) => void>((event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDrag(null);

    if (!over) return;
    const data = active.data.current as CategoryDragData | undefined;

    if (!data) return;
    const folder: unknown = over.data.current?.savedFolderPath;

    if (isString(folder)) {
      if (data.type === "torrent") setMove({ torrent: data, folder });

      return;
    }

    addCategoryEntry(String(over.id), data);
  }, []);

  const handleDragCancel = useCallback<() => void>(() => setActiveDrag(null), []);

  return {
    activeDrag,
    sensors,
    handleDragStart,
    handleDragEnd,
    handleDragCancel,
    move,
    handleCloseMove: () => setMove(null),
  };
}
