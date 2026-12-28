import type { QueryObserverResult } from "@tanstack/react-query";
import type { FranchiseGraph } from "@/types/anilist/anilist";
import type { Simulation } from "d3-force";
import { Network } from "lucide-react";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";

import { anilistApi } from "@/api/anilist.api";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { useFranchiseViewport } from "@/hooks/anilist/franchise.hook";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { collapseGraph } from "@/lib/core/anilist/collapse.utils";
import { countFranchiseGroups } from "@/lib/anilist/franchise.utils";
import {
  filterGraph,
  filterFranchiseNodes,
  calcNodeRelationMap,
  computeMainlineIds,
  relationGroup,
} from "@/lib/graphics/graph.utils";
import {
  computeNodeDimensions,
  computeGraphMetrics,
  buildSimNodes,
  runFranchiseSim,
} from "@/lib/core/player/sim.utils";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import { isError as isErrorInstance } from "@hullperse/hp_utils/is";
import type { ScheduledTask } from "@/types/core/shared";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import type {
  FranchiseNodePosition,
  DragState,
  RelationFilter,
  SimNode,
  FranchiseGraphOpts,
} from "@/types/anilist/anilist";

import { FranchiseGraph as FranchiseGraphView } from "@/routes/components/anilist/franchise/graph.franchise";
import { FranchiseList } from "@/routes/components/anilist/franchise/list.franchise";
import { FranchiseToolbar } from "@/routes/components/anilist/franchise/toolbar.franchise";

const LOADING_HEIGHT = 300;

function FranchiseGraphSection({
  animeId,
  entryLookup,
  scoreFormat,
  onRelated,
  expanded = false,
}: FranchiseGraphOpts) {
  const {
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
  } = useLogicPart2({ animeId, expanded });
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

    setPositions(initialPositions);

    const sim = runFranchiseSim(simNodes, containerWidth, totalH, dims, (nextPositions) => {
      setPositions(nextPositions);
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
    setPositions,
  ]);

  const { handleNodeClick } = useLogicPart3({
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
  });

  const handleNodeMouseDown = useCallback<(e: React.MouseEvent, nodeId: number) => void>(
    (e: React.MouseEvent, nodeId: number) => {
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

  const toggleFilter = (group: RelationFilter) => {
    setActiveFilters((prev) => {
      const next = new Set(prev);

      if (next.has(group)) next.delete(group);
      else next.add(group);

      return next;
    });
  };

  const handleRefetch = useCallback<() => Promise<QueryObserverResult<FranchiseGraph, Error>>>(
    () => refetch(),
    [refetch],
  );

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 p-4 text-sm">
        <span className="text-destructive windows95-text">
          {t("anilist.franchise.load.error", {
            error: isErrorInstance(error) ? error.message : t("anilist.franchise.unknown.error"),
          })}
        </span>
        <Button
          onClick={handleRefetch}
          className="cursor-pointer px-2 py-1 text-xs"
          variant="default"
        >
          {t("anilist.franchise.retry")}
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center" style={{ height: LOADING_HEIGHT }}>
        <SmallLoader />
      </div>
    );
  }

  if (!data || data.nodes.length === 0) {
    return <EmptyState icon={Network} title={t("anilist.franchise.empty")} className="h-20 p-2" />;
  }

  const pos = positions;
  const matchCount = (listView ? listMatchIds : graphMatchIds)?.size ?? null;

  return (
    <div className="flex flex-col gap-1.5">
      <renderParts.part1
        activeFilters={activeFilters}
        groupCounts={groupCounts}
        searchQuery={searchQuery}
        matchCount={matchCount}
        listView={listView}
        isFetching={isFetching}
        toggleFilter={toggleFilter}
        setSearchQuery={setSearchQuery}
        handleToggleView={handleToggleView}
        handleFocusCurrent={handleFocusCurrent}
        handleResetSimulation={handleResetSimulation}
        setRefresh={setRefresh}
        animeId={animeId}
      />

      <renderParts.part2
        containerRef={containerRef}
        displayH={displayH}
        listView={listView}
        filtered={filtered}
        animeId={animeId}
        entryLookup={entryLookup}
        relationMap={relationMap}
        mainlineIds={mainlineIds}
        listMatchIds={listMatchIds}
        scoreFormat={scoreFormat}
        handleNodeClick={handleNodeClick}
        collapsed={collapsed}
        containerWidth={containerWidth}
        totalH={totalH}
        dims={dims}
        pos={pos}
        graphMatchIds={graphMatchIds}
        viewport={viewport}
        handleNodeMouseDown={handleNodeMouseDown}
      />
    </div>
  );
}

export default FranchiseGraphSection;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  activeFilters,
  groupCounts,
  searchQuery,
  matchCount,
  listView,
  isFetching,
  toggleFilter,
  setSearchQuery,
  handleToggleView,
  handleFocusCurrent,
  handleResetSimulation,
  setRefresh,
  animeId,
}: {
  activeFilters: Set<"OTHER" | "PREQUEL" | "SEQUEL" | "SIDE_STORY" | "SPIN_OFF">;
  groupCounts: Record<"OTHER" | "PREQUEL" | "SEQUEL" | "SIDE_STORY" | "SPIN_OFF", number>;
  searchQuery: string;
  matchCount: number | null;
  listView: boolean;
  isFetching: boolean;
  toggleFilter: (group: "OTHER" | "PREQUEL" | "SEQUEL" | "SIDE_STORY" | "SPIN_OFF") => void;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  handleToggleView: () => void;
  handleFocusCurrent: () => void;
  handleResetSimulation: () => void;
  setRefresh: React.Dispatch<React.SetStateAction<{ id: number; key: number }>>;
  animeId: number;
}) {
  return (
    <FranchiseToolbar
      activeFilters={activeFilters}
      groupCounts={groupCounts}
      searchQuery={searchQuery}
      matchCount={matchCount}
      listView={listView}
      refreshing={isFetching}
      onToggleFilter={toggleFilter}
      onSearchChange={setSearchQuery}
      onToggleView={handleToggleView}
      onFocusCurrent={handleFocusCurrent}
      onResetLayout={handleResetSimulation}
      onRefresh={() =>
        setRefresh((prev) => ({
          id: animeId,
          key: prev.id === animeId ? prev.key + 1 : 1,
        }))
      }
    />
  );
}

function renderPart2({
  containerRef,
  displayH,
  listView,
  filtered,
  animeId,
  entryLookup,
  relationMap,
  mainlineIds,
  listMatchIds,
  scoreFormat,
  handleNodeClick,
  collapsed,
  containerWidth,
  totalH,
  dims,
  pos,
  graphMatchIds,
  viewport,
  handleNodeMouseDown,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  displayH: number;
  listView: boolean;
  filtered: import("@/types/anilist/anilist").FilteredGraph | null;
  animeId: number;
  entryLookup: import("@/types/anilist/entries").EntryLookup | undefined;
  relationMap: Map<number, string>;
  mainlineIds: Set<number>;
  listMatchIds: Set<number> | null;
  scoreFormat: import("@/types/anilist/anilist.score").AnilistScoreFormat | null | undefined;
  handleNodeClick: (nodeId: number) => void;
  collapsed: import("@/types/anilist/anilist").CollapsedGraph | null;
  containerWidth: number;
  totalH: number;
  dims: { h: number; imgH: number; scale: number; w: number };
  pos: Map<number, import("@/types/anilist/anilist").FranchiseNodePosition>;
  graphMatchIds: Set<number> | null;
  viewport: import("@/types/anilist/anilist.ui").FranchiseViewport;
  handleNodeMouseDown: (e: React.MouseEvent<Element, MouseEvent>, nodeId: number) => void;
}) {
  return (
    <section
      ref={containerRef}
      className="windows95-border bg-field relative overflow-hidden"
      style={{ height: displayH }}
    >
      {listView
        ? filtered && (
            <FranchiseList
              nodes={[...filtered.nodeMap.values()]}
              edges={filtered.edges}
              animeId={animeId}
              entryLookup={entryLookup}
              relationMap={relationMap}
              mainlineIds={mainlineIds}
              searchMatchIds={listMatchIds}
              scoreFormat={scoreFormat}
              onNodeClick={handleNodeClick}
            />
          )
        : collapsed && (
            <FranchiseGraphView
              filtered={collapsed.graph}
              animeId={animeId}
              containerWidth={containerWidth}
              totalHeight={totalH}
              dims={dims}
              positions={pos}
              relationMap={relationMap}
              searchMatchIds={graphMatchIds}
              viewport={viewport}
              onNodeClick={handleNodeClick}
              onNodeMouseDown={handleNodeMouseDown}
            />
          )}
    </section>
  );
}

function useLogicPart1({ animeId, expanded }: { animeId: number; expanded: boolean }) {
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

  const filtered = useMemo<import("@/types/anilist/anilist").FilteredGraph | null>(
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
  const collapsed = useMemo<import("@/types/anilist/anilist").CollapsedGraph | null>(() => {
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

function useLogicPart2({ animeId, expanded }: { animeId: number; expanded: boolean }) {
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
  } = useLogicPart1({ animeId, expanded });

  const animeNodes = useMemo<import("@/types/anilist/anilist").FranchiseNode[]>(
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

function useLogicPart3({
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
}: {
  dragging: import("@/types/anilist/anilist").DragState | null;
  getScale: () => number;
  dragMovedRef: React.RefObject<boolean>;
  dragPointRef: React.RefObject<{ x: number; y: number } | null>;
  dragRafRef: React.RefObject<import("@/types/core/shared").ScheduledTask | null>;
  setPositions: React.Dispatch<
    React.SetStateAction<Map<number, import("@/types/anilist/anilist").FranchiseNodePosition>>
  >;
  setDragging: React.Dispatch<
    React.SetStateAction<import("@/types/anilist/anilist").DragState | null>
  >;
  expanded: boolean;
  listView: boolean;
  positions: Map<number, import("@/types/anilist/anilist").FranchiseNodePosition>;
  collapsed: import("@/types/anilist/anilist").CollapsedGraph | null;
  animeId: number;
  zoomedAnimeIdRef: React.RefObject<number | null>;
  handleFocusCurrent: () => void;
  focusAfterLayoutRef: React.RefObject<boolean>;
  setExpandedGroups: React.Dispatch<
    React.SetStateAction<Set<"OTHER" | "PREQUEL" | "SEQUEL" | "SIDE_STORY" | "SPIN_OFF">>
  >;
  onRelated: ((id: number) => void) | undefined;
}) {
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
