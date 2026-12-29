import { useFranchiseDrag } from "@/hooks/anilist/franchise/drag.hook";
import { useFranchiseLayout } from "@/hooks/anilist/franchise/graph.hook";
import { useFranchiseGraph } from "@/hooks/anilist/franchise/section.hook";
import type { FranchiseGraphOpts, RelationFilter } from "@/types/anilist/anilist";
import { FranchiseToolbar } from "@/routes/components/anilist/franchise/toolbar.franchise";
import FranchiseCanvas from "@/routes/components/anilist/franchise/canvas.franchise";
import FranchiseStatus from "@/routes/components/anilist/franchise/status.franchise";

function FranchiseGraphSection({
  animeId,
  entryLookup,
  scoreFormat,
  onRelated,
  expanded = false,
}: FranchiseGraphOpts) {
  const {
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
  } = useFranchiseGraph({ animeId, expanded });
  const { dims, totalH, displayH, handleNodeMouseDown } = useFranchiseLayout({
    totalNodes,
    expanded,
    listView,
    resetKey,
    collapsed,
    containerWidth,
    animeId,
    relationMap,
    mainlineIds,
    applyPositions: setPositions,
    simRef,
    positionsRef,
    dragMovedRef,
    setDragging,
  });

  const { handleNodeClick } = useFranchiseDrag({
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

  const toggleFilter = (group: RelationFilter) => {
    setActiveFilters((prev) => {
      const next = new Set(prev);

      if (next.has(group)) next.delete(group);
      else next.add(group);

      return next;
    });
  };

  const hasData = Boolean(data && data.nodes.length > 0);

  if (isError || isLoading || !hasData) {
    return (
      <FranchiseStatus
        isLoading={isLoading}
        isError={isError}
        error={error}
        hasData={hasData}
        onRetry={refetch}
      />
    );
  }

  const matchCount = (listView ? listMatchIds : graphMatchIds)?.size ?? null;

  return (
    <div className="flex flex-col gap-1.5">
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

      <FranchiseCanvas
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
        onNodeClick={handleNodeClick}
        collapsed={collapsed}
        containerWidth={containerWidth}
        totalH={totalH}
        dims={dims}
        positions={positions}
        graphMatchIds={graphMatchIds}
        viewport={viewport}
        onNodeMouseDown={handleNodeMouseDown}
      />
    </div>
  );
}

export default FranchiseGraphSection;
