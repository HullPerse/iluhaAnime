import { scheduleTask } from "@hullperse/hp_utils/shared";
import { useCallback, useEffect } from "react";

import type { FranchiseDragOptions } from "@/types/anilist/franchise/section";

export function useFranchiseDrag({
  dragging,
  getScale,
  dragMovedRef,
  dragPointRef,
  dragRafRef,
  setPositions,
  setDragging,
  expanded,
  listView,
  positions,
  collapsed,
  animeId,
  zoomedAnimeIdRef,
  handleFocusCurrent,
  focusAfterLayoutRef,
  setExpandedGroups,
  onRelated,
}: FranchiseDragOptions) {
  useEffect(() => {
    if (!dragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const scale = getScale();
      const dx = (e.clientX - dragging.startMouseX) / scale;
      const dy = (e.clientY - dragging.startMouseY) / scale;

      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) dragMovedRef.current = true;
      dragPointRef.current = { x: dragging.startNodeX + dx, y: dragging.startNodeY + dy };

      if (dragRafRef.current !== null) return;
      dragRafRef.current = scheduleTask("raf", 0, () => {
        dragRafRef.current = null;
        const point = dragPointRef.current;
        dragPointRef.current = null;

        if (!point) return;
        setPositions((prev) => {
          const next = new Map(prev);
          next.set(dragging.id, point);

          return next;
        });
      });
    };

    const handleMouseUp = () => {
      dragRafRef.current?.cancel();
      dragRafRef.current = null;
      dragPointRef.current = null;
      setDragging(null);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [dragging, getScale, dragRafRef, dragPointRef, setDragging, dragMovedRef, setPositions]);

  useEffect(() => {
    if (!expanded || listView || positions.size === 0) return;

    if (!collapsed?.graph.nodeMap.has(animeId)) return;

    if (zoomedAnimeIdRef.current === animeId) return;
    zoomedAnimeIdRef.current = animeId;
    handleFocusCurrent();
  }, [expanded, listView, positions, collapsed, animeId, handleFocusCurrent, zoomedAnimeIdRef]);

  useEffect(() => {
    if (listView || positions.size === 0) return;

    if (!collapsed?.graph.nodeMap.has(animeId)) return;

    if (!focusAfterLayoutRef.current) return;
    focusAfterLayoutRef.current = false;
    handleFocusCurrent();
  }, [listView, positions, collapsed, animeId, handleFocusCurrent, focusAfterLayoutRef]);

  const handleNodeClick = useCallback<(nodeId: number) => void>(
    (nodeId: number) => {
      if (dragMovedRef.current) return;

      if (nodeId < 0) {
        const info = collapsed?.aggregators.get(nodeId);

        if (!info) return;
        setExpandedGroups((prev) => {
          const next = new Set(prev);

          if (next.has(info.group)) next.delete(info.group);
          else next.add(info.group);

          return next;
        });

        return;
      }

      onRelated?.(nodeId);
    },
    [onRelated, collapsed, setExpandedGroups, dragMovedRef],
  );

  return { handleNodeClick };
}
