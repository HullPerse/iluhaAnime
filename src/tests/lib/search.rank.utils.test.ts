import { describe, expect, it } from "vite-plus/test";

import {
  dedupAnimeResults,
  filterAnimeResults,
  sortAnimeResults,
} from "@/lib/core/text/results.utils";
import { parseSearchQuery } from "@/lib/search/query.parse.utils";
import { scoreAnimeRelease } from "@/lib/search/search.rank.utils";
import type { SearchFilters } from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";

const FRESH_FILTERS: SearchFilters = {
  codec: "all",
  hasMagnet: false,
  language: "all",
  minSeeders: 0,
  quality: "all",
  sizeMax: 0,
  sizeMin: 0,
};

function item(overrides: Partial<Anime> & Pick<Anime, "title">): Anime {
  return {
    category: "1_2",
    leechers: 1,
    link: `https://example.test/${overrides.title}`,
    magnet: `magnet:?xt=urn:btih:${overrides.title.length}${overrides.title.charCodeAt(0).toString(16)}`,
    seeders: 10,
    size: "1 GiB",
    torrent: "https://example.test/file.torrent",
    ...overrides,
  };
}

describe("search/ranking", () => {
  it("ranks title matches and healthy seeds above dead and cam releases", () => {
    const good = item({ seeders: 80, title: "[Group] Frieren 1080p x265" });
    const dead = item({ seeders: 0, title: "[Group] Frieren 1080p x265" });
    const cam = item({ seeders: 200, title: "[Group] Frieren 2024 HDCAM 1080p" });
    const query = parseSearchQuery("frieren");

    const scored = [dead, cam, good]
      .map((entry) => ({ score: scoreAnimeRelease(entry, query), entry }))
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.entry);

    expect(scored[0]).toBe(good);
    expect(scored[1]).toBe(dead);
    expect(scored[2]).toBe(cam);
  });

  it("sorts by relevance according to the requested direction", () => {
    const strong = item({ seeders: 90, title: "Frieren 1080p x265" });
    const weak = item({ seeders: 2, title: "Unrelated 480p cam" });
    const query = parseSearchQuery("frieren");

    expect(
      sortAnimeResults([weak, strong], "relevance", "desc", query)?.map((x) => x.title),
    ).toEqual([strong.title, weak.title]);
    expect(
      sortAnimeResults([weak, strong], "relevance", "asc", query)?.map((x) => x.title),
    ).toEqual([weak.title, strong.title]);
  });

  it("filters with query operators and active filters", () => {
    const match = item({ seeders: 30, title: "Frieren 1080p x265" });
    const low = item({ seeders: 2, title: "Frieren 1080p x265" });
    const results = filterAnimeResults(
      [match, low],
      { ...FRESH_FILTERS, minSeeders: 10 },
      parseSearchQuery("res:1080p codec:x265"),
    );

    expect(results?.map((entry) => entry.title)).toEqual([match.title]);
  });

  it("deduplicates by infohash and title plus size preferring the better score", () => {
    const weak = item({ magnet: "magnet:?xt=urn:btih:abcdef", seeders: 1, title: "Frieren 1080p" });
    const strong = item({
      magnet: "magnet:?xt=urn:btih:ABCDEF",
      seeders: 50,
      title: "Frieren 1080p",
    });
    const titleA = item({ magnet: "", seeders: 3, title: "Other 720p", size: "500 MiB" });
    const titleB = item({ magnet: "", seeders: 30, title: "Other  720p", size: "500 MiB" });

    expect(
      dedupAnimeResults([weak, strong, titleA, titleB])?.map((entry) => entry.seeders),
    ).toEqual([50, 30]);
  });
});
