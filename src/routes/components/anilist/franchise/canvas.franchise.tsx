import { FranchiseGraph as FranchiseGraphView } from "@/routes/components/anilist/franchise/graph.franchise";
import { FranchiseList } from "@/routes/components/anilist/franchise/list.franchise";
import type { FranchiseCanvasProps } from "@/types/anilist/ui";

function FranchiseCanvas({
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
  onNodeClick,
  collapsed,
  containerWidth,
  totalH,
  dims,
  positions,
  graphMatchIds,
  viewport,
  onNodeMouseDown,
}: FranchiseCanvasProps) {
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
              onNodeClick={onNodeClick}
            />
          )
        : collapsed && (
            <FranchiseGraphView
              filtered={collapsed.graph}
              animeId={animeId}
              containerWidth={containerWidth}
              totalHeight={totalH}
              dims={dims}
              positions={positions}
              relationMap={relationMap}
              searchMatchIds={graphMatchIds}
              viewport={viewport}
              onNodeClick={onNodeClick}
              onNodeMouseDown={onNodeMouseDown}
            />
          )}
    </section>
  );
}

export default FranchiseCanvas;
