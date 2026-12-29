import { scheduleTask } from "@hullperse/hp_utils/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import { useFranchiseViewport } from "@/hooks/anilist/franchise.hook";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { collapseGraph } from "@/lib/core/anilist/collapse.utils";
import { calcNodeRelationMap, computeMainlineIds, filterGraph } from "@/lib/graphics/graph.utils";
import type {
  CollapsedGraph,
  DragState,
  FilteredGraph,
  FranchiseNodePosition,
  RelationFilter,
  SimNode,
} from "@/types/anilist/anilist";
import type { FranchiseSectionOpts } from "@/types/anilist/franchise/section";
import type { ScheduledTask } from "@/types/core/shared";
import type { Simulation } from "d3-force";

export function useFranchiseState({ animeId, expanded }: FranchiseSectionOpts) {
  const { t } = useI18n();
  const [activeFilters, setActiveFilters] = useState<Set<RelationFilter>>(
    () => new Set(["SEQUEL", "PREQUEL", "SIDE_STORY"]),
  );
  const [positions, setPositions] = useState<Map<number, FranchiseNodePosition>>(new Map());
  const [containerWidth, setContainerWidth] = useState<number>(800);
  const [dragging, setDragging] = useState<DragState | null>(null);
  const [refresh, setRefresh] = useState<{ id: number; key: number }>({ id: animeId, key: 0 });
  const refreshKey = refresh.id === animeId ? refresh.key : 0;
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [resetKey, setResetKey] = useState<number>(0);
  const [listView, setListView] = useState<boolean>(true);
  const [expandedGroups, setExpandedGroups] = useState<Set<RelationFilter>>(new Set());

  const containerRef = useRef<HTMLDivElement>(null);
  const simRef = useRef<Simulation<SimNode, undefined> | null>(null);
  const viewport = useFranchiseViewport();
  const { getScale, zoomToElement } = viewport;
  const dragMovedRef = useRef<boolean>(false);
  const dragRafRef = useRef<ScheduledTask | null>(null);
  const dragPointRef = useRef<{ x: number; y: number } | null>(null);
  const zoomedAnimeIdRef = useRef<number | null>(null);
  const lastAnimeIdRef = useRef<number>(animeId);
  const focusAfterLayoutRef = useRef<boolean>(false);
  const positionsRef = useRef<Map<number, FranchiseNodePosition>>(positions);
  useEffect(() => {
    positionsRef.current = positions;
  }, [positions]);

  const handleFocusCurrent = useCallback<() => void>(() => {
    scheduleTask("raf", 0, () => {
      zoomToElement(`franchise-node-${animeId}`, 1.5, 300);
    });
  }, [animeId, zoomToElement]);

  const { data, isLoading, isFetching, isError, error, refetch } = useAppQuery("static", {
    queryKey: queryKeys.animeFranchiseRefresh(animeId, refreshKey),
    queryFn: () => anilistApi.getAnimeFranchise(animeId, refreshKey ? "fresh" : "all"),
    staleTime: Infinity,
    enabled: expanded,
  });

  useEffect(() => {
    if (lastAnimeIdRef.current === animeId) return;
    lastAnimeIdRef.current = animeId;
    setSearchQuery("");
    setResetKey((key) => key + 1);
    setExpandedGroups(new Set());
    zoomedAnimeIdRef.current = null;
  }, [animeId]);

  const filtered = useMemo<FilteredGraph | null>(
    () => (data ? filterGraph(data, activeFilters, !listView) : null),
    [data, activeFilters, listView],
  );

  const relationMap = useMemo<Map<number, string>>(
    () =>
      data && filtered ? calcNodeRelationMap(data, filtered.nodeMap) : new Map<number, string>(),
    [data, filtered],
  );

  const mainlineIds = useMemo<Set<number>>(
    () =>
      data && filtered ? computeMainlineIds(data, filtered.nodeMap, animeId) : new Set<number>(),
    [data, filtered, animeId],
  );
  const collapsed = useMemo<CollapsedGraph | null>(() => {
    if (!filtered) return null;

    return collapseGraph(filtered, relationMap, animeId, 10, expandedGroups);
  }, [filtered, relationMap, animeId, expandedGroups]);

  return {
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
  };
}
