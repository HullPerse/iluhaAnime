import type { MouseEvent as ReactMouseEvent } from "react";
import { useCallback, useEffect, useMemo } from "react";

import {
  buildSimNodes,
  computeGraphMetrics,
  computeNodeDimensions,
  runFranchiseSim,
} from "@/lib/core/player/sim.utils";
import type { FranchiseLayoutOpts } from "@/types/anilist/franchise/layout";

export function useFranchiseLayout({
  totalNodes,
  expanded,
  listView,
  resetKey,
  collapsed,
  containerWidth,
  animeId,
  relationMap,
  mainlineIds,
  applyPositions,
  simRef,
  positionsRef,
  dragMovedRef,
  setDragging,
}: FranchiseLayoutOpts) {
  const dims = useMemo<{ h: number; imgH: number; scale: number; w: number }>(
    () => computeNodeDimensions(totalNodes),
    [totalNodes],
  );
  const { totalH, displayH } = useMemo<{ displayH: number; totalH: number }>(
    () => computeGraphMetrics(totalNodes),
    [totalNodes],
  );

  useEffect(() => {
    if (!expanded || listView) return;

    if (resetKey < 0) return;

    if (!collapsed || collapsed.graph.nodeMap.size === 0) return;

    const { simNodes, initialPositions } = buildSimNodes(
      collapsed.graph,
      containerWidth,
      animeId,
      totalH,
      dims,
      relationMap,
      mainlineIds,
    );

    applyPositions(initialPositions);

    const sim = runFranchiseSim(simNodes, containerWidth, totalH, dims, (nextPositions) => {
      applyPositions(nextPositions);
    });

    simRef.current = sim;

    return () => {
      sim.stop();
      simRef.current = null;
    };
  }, [
    collapsed,
    animeId,
    containerWidth,
    totalH,
    dims,
    resetKey,
    relationMap,
    mainlineIds,
    expanded,
    listView,
    simRef,
    applyPositions,
  ]);

  const handleNodeMouseDown = useCallback<(e: ReactMouseEvent, nodeId: number) => void>(
    (e: ReactMouseEvent, nodeId: number) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      dragMovedRef.current = false;
      simRef.current?.alpha(0).stop();
      const p = positionsRef.current.get(nodeId);

      if (!p) return;
      setDragging({
        id: nodeId,
        startMouseX: e.clientX,
        startMouseY: e.clientY,
        startNodeX: p.x,
        startNodeY: p.y,
      });
    },
    [simRef, setDragging, dragMovedRef, positionsRef],
  );

  return { dims, totalH, displayH, handleNodeMouseDown };
}
