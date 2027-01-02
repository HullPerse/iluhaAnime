import { describe, expect, it } from "vite-plus/test";

import { buildFranchiseSecs } from "@/lib/anilist/franchise.utils";
import type { FranchiseEdge, FranchiseNode } from "@/types/anilist/anilist";

function node(id: number, title: string, year: number): FranchiseNode {
  return {
    id,
    title,
    year,
    cover_url: null,
    episodes: 12,
    score: null,
    format: "TV",
    media_type: "ANIME",
    status: "FINISHED",
    next_airing_episode: null,
  };
}

describe("buildFranchiseSecs", () => {
  it("orders a wide ready set by year, title, and id without relying on repeated sorts", () => {
    const root = node(10, "Root", 2020);
    const nodes = [
      root,
      node(1, "Beta", 2005),
      node(2, "Alpha", 2005),
      node(3, "Early", 2001),
      node(4, "Alpha", 2005),
    ];
    const edges: FranchiseEdge[] = nodes
      .slice(1)
      .map((entry) => ({ source: root.id, target: entry.id, relation_type: "SEQUEL" }));
    const mainlineIds = new Set(nodes.map((entry) => entry.id));
    const relationMap = new Map<number, string>([[root.id, "ROOT"]]);

    for (const entry of nodes.slice(1)) relationMap.set(entry.id, "SEQUEL");

    const sections = buildFranchiseSecs(nodes, edges, mainlineIds, relationMap);

    expect(sections).toHaveLength(1);
    expect(sections[0]?.key).toBe("mainline");
    expect(sections[0]?.items.map((entry) => entry.id)).toEqual([10, 3, 2, 4, 1]);
  });

  it("keeps prequel edges oriented toward the sequel and groups non-mainline entries", () => {
    const root = node(1, "Root", 2010);
    const prequel = node(2, "Prequel", 2005);
    const sequel = node(3, "Sequel", 2012);
    const spinOff = node(4, "Spin-off", 2011);
    const mainlineIds = new Set([1, 2, 3]);
    const edges: FranchiseEdge[] = [
      { source: root.id, target: prequel.id, relation_type: "PREQUEL" },
      { source: root.id, target: sequel.id, relation_type: "SEQUEL" },
    ];
    const relationMap = new Map<number, string>([
      [root.id, "ROOT"],
      [prequel.id, "PREQUEL"],
      [sequel.id, "SEQUEL"],
      [spinOff.id, "SIDE_STORY"],
    ]);
    const sections = buildFranchiseSecs(
      [root, prequel, sequel, spinOff],
      edges,
      mainlineIds,
      relationMap,
    );

    expect(sections[0]?.items.map((entry) => entry.id)).toEqual([2, 1, 3]);
    expect(sections[1]?.items.map((entry) => entry.id)).toEqual([4]);
  });
});
