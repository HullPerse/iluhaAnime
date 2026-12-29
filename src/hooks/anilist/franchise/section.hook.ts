import { useCallback, useEffect, useMemo } from "react";

import { useFranchiseState } from "@/hooks/anilist/franchise/state.hook";
import { countFranchiseGroups } from "@/lib/anilist/franchise.utils";
import {
  calcNodeRelationMap,
  filterFranchiseNodes,
  relationGroup,
} from "@/lib/graphics/graph.utils";
import type { FranchiseNode } from "@/types/anilist/anilist";
import type { FranchiseSectionOpts } from "@/types/anilist/franchise/section";

export function useFranchiseGraph({ animeId, expanded }: FranchiseSectionOpts) {
  const {
    t,
    activeFilters,
    setActiveFilters,
    positions,
    setPositions,
    containerWidth,
    setContainerWidth,
    dragging,
    setDragging,
    setRefresh,
    searchQuery,
    setSearchQuery,
    resetKey,
    setResetKey,
    listView,
    setListView,
    setExpandedGroups,
    containerRef,
    simRef,
    viewport,
    getScale,
    dragMovedRef,
    dragRafRef,
    dragPointRef,
    zoomedAnimeIdRef,
    focusAfterLayoutRef,
    positionsRef,
    handleFocusCurrent,
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
    filtered,
    relationMap,
    mainlineIds,
    collapsed,
  } = useFranchiseState({ animeId, expanded });

  const animeNodes = useMemo<FranchiseNode[]>(
    () =>
      data
        ? data.nodes.filter(
            (node) =>
              node.id === data.root_id ||
              node.media_type === data.nodes.find((root) => root.id === data.root_id)?.media_type ||
              node.media_type == null,
          )
        : [],
    [data],
  );

  const fullRelationMap = useMemo<Map<number, string>>(
    () =>
      data
        ? calcNodeRelationMap(data, new Map(animeNodes.map((node) => [node.id, node])))
        : new Map<number, string>(),
    [data, animeNodes],
  );

  const groupCounts = useMemo<
    Record<"SEQUEL" | "PREQUEL" | "SIDE_STORY" | "SPIN_OFF" | "OTHER", number>
  >(
    () => countFranchiseGroups(animeNodes, fullRelationMap, data?.root_id ?? 0),
    [animeNodes, fullRelationMap, data],
  );

  const listMatchIds = useMemo<Set<number> | null>(
    () => (filtered ? filterFranchiseNodes(filtered.nodeMap, searchQuery) : null),
    [searchQuery, filtered],
  );

  const graphMatchIds = useMemo<Set<number> | null>(() => {
    const matches = collapsed ? filterFranchiseNodes(collapsed.graph.nodeMap, searchQuery) : null;

    if (!matches || !collapsed || collapsed.aggregators.size === 0) return matches;
    const lower = searchQuery.toLowerCase().trim();

    for (const [aggId, info] of collapsed.aggregators) {
      if (matches.has(aggId)) continue;

      for (const node of filtered?.nodeMap.values() ?? []) {
        if (relationGroup(relationMap.get(node.id) ?? "UNKNOWN") !== info.group) continue;

        if (node.title.toLowerCase().includes(lower)) {
          matches.add(aggId);
          break;
        }
      }
    }

    return matches;
  }, [collapsed, filtered, relationMap, searchQuery]);

  useEffect(() => {
    const el = containerRef.current;

    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setContainerWidth(entry.contentRect.width || 800);
    });
    ro.observe(el);

    return () => ro.disconnect();
  }, [containerRef, setContainerWidth]);

  const handleResetSimulation = useCallback<() => void>(() => {
    focusAfterLayoutRef.current = true;
    setResetKey((k) => k + 1);
  }, [setResetKey, focusAfterLayoutRef]);

  const handleToggleView = useCallback<() => void>(() => {
    if (listView) focusAfterLayoutRef.current = true;
    setListView((value) => !value);
  }, [listView, focusAfterLayoutRef, setListView]);

  const totalNodes = collapsed?.graph.nodeMap.size ?? 0;

  return {
    t,
    activeFilters,
    setActiveFilters,
    positions,
    setPositions,
    containerWidth,
    dragging,
    setDragging,
    setRefresh,
    searchQuery,
    setSearchQuery,
    resetKey,
    listView,
    setExpandedGroups,
    containerRef,
    simRef,
    viewport,
    getScale,
    dragMovedRef,
    dragRafRef,
    dragPointRef,
    zoomedAnimeIdRef,
    focusAfterLayoutRef,
    positionsRef,
    handleFocusCurrent,
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
    filtered,
    relationMap,
    mainlineIds,
    collapsed,
    groupCounts,
    listMatchIds,
    graphMatchIds,
    handleResetSimulation,
    handleToggleView,
    totalNodes,
  };
}
