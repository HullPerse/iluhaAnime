import { describe, expect, it } from "vite-plus/test";

import { calcNodeRelationMap, computeMainlineIds } from "@/lib/graphics/graph.utils";
import type { FranchiseEdge, FranchiseGraph, FranchiseNode } from "@/types/anilist/anilist";

function node(id: number): FranchiseNode {
  return {
    id,
    title: `Node ${id}`,
    cover_url: null,
    episodes: 12,
    score: null,
    format: "TV",
    media_type: "ANIME",
    year: 2000,
    status: "FINISHED",
    next_airing_episode: null,
  };
}

function graphOf(nodes: number[], edges: FranchiseEdge[]): FranchiseGraph {
  return { root_id: 1, nodes: nodes.map(node), edges };
}

describe("graph BFS helpers", () => {
  it("keeps breadth-first insertion order in mainline ids and relation types", () => {
    const graph = graphOf(
      [1, 2, 3, 4, 5, 6],
      [
        { source: 1, target: 2, relation_type: "SEQUEL" },
        { source: 1, target: 3, relation_type: "PREQUEL" },
        { source: 2, target: 4, relation_type: "SEQUEL" },
        { source: 3, target: 5, relation_type: "SIDE_STORY" },
        { source: 4, target: 6, relation_type: "SEQUEL" },
        { source: 1, target: 99, relation_type: "SEQUEL" },
      ],
    );
    const nodeMap = new Map(graph.nodes.map((entry) => [entry.id, entry]));

    const mainline = computeMainlineIds(graph, nodeMap, 1);
    const relation = calcNodeRelationMap(graph, nodeMap);

    expect([...mainline]).toEqual([1, 2, 3, 4, 6]);
    expect([...relation.entries()]).toEqual([
      [1, "ROOT"],
      [2, "SEQUEL"],
      [3, "PREQUEL"],
      [4, "SEQUEL"],
      [5, "SIDE_STORY"],
      [6, "SEQUEL"],
    ]);
  });

  it("ignores relations outside movies or sequels for the mainline but keeps them in relations", () => {
    const graph = graphOf(
      [1, 2, 3],
      [
        { source: 1, target: 2, relation_type: "ADAPTATION" },
        { source: 1, target: 3, relation_type: "SEQUEL" },
      ],
    );
    const nodeMap = new Map(graph.nodes.map((entry) => [entry.id, entry]));

    expect([...computeMainlineIds(graph, nodeMap, 1)]).toEqual([1, 3]);
    expect(calcNodeRelationMap(graph, nodeMap).get(2)).toBe("ADAPTATION");
  });
});
