import { describe, expect, it } from "vite-plus/test";

import { parseSearchQuery } from "@/lib/search/query.parse.utils";
import { matchesSearchQuery } from "@/lib/search/release.match.utils";
import { parseReleaseInfo } from "@/lib/search/release.parse.utils";
import type { Anime } from "@/types/torrent/torrent";

function release(overrides: Partial<Anime> = {}): Anime {
  return {
    category: "1_2",
    leechers: 2,
    link: "https://example.test/1",
    magnet: "magnet:?xt=urn:btih:ABC",
    seeders: 40,
    size: "1.5 GiB",
    title: "[SubsPlease] Frieren - 12 (1080p) [HEVC][Dual Audio]",
    torrent: "https://example.test/1.torrent",
    ...overrides,
  };
}

describe("search/release parser", () => {
  it("parses episode releases with trusted groups and audio", () => {
    const info = parseReleaseInfo(release().title);

    expect(info).toMatchObject({
      resolution: "1080p",
      source: null,
      codecs: ["x265"],
      audio: ["dual"],
      hdr: false,
      dv: false,
      cam: false,
      pack: false,
      trusted: true,
      year: null,
      season: null,
      episode: 12,
      group: "SubsPlease",
    });
  });

  it("parses dotted movie releases with separators inside tags", () => {
    const info = parseReleaseInfo("Movie.2023.2160p.WEB-DL.H.265.HDR.DV.Atmos-GROUP");

    expect(info).toMatchObject({
      resolution: "2160p",
      source: "web-dl",
      codecs: ["x265"],
      audio: ["atmos"],
      hdr: true,
      dv: true,
      cam: false,
      pack: false,
      trusted: false,
      year: 2023,
      group: "GROUP",
    });
  });

  it("parses season packs, sources and trusted group names", () => {
    const info = parseReleaseInfo("[MOOZZI2] Anime Season 2 Complete 1080p Blu-Ray FLAC x264");

    expect(info).toMatchObject({
      resolution: "1080p",
      source: "bluray",
      codecs: ["x264"],
      audio: ["flac"],
      pack: true,
      trusted: true,
      season: 2,
      group: "MOOZZI2",
    });
  });

  it("parses SxxExx episode markers", () => {
    const info = parseReleaseInfo("Show.S02E05.720p.HDTV.x264-RARBG");

    expect(info).toMatchObject({
      resolution: "720p",
      source: "hdtv",
      codecs: ["x264"],
      season: 2,
      episode: 5,
      group: "RARBG",
    });
  });

  it("detects cam releases and dimension-based resolution", () => {
    const cam = parseReleaseInfo("Movie 2024 HDCAM 1920x1080");
    const microhd = parseReleaseInfo("Show 720p");

    expect(cam).toMatchObject({ resolution: "1080p", source: "cam", cam: true });
    expect(microhd.resolution).toBe("720p");
  });
});

describe("search/query matching", () => {
  it("matches parsed operators against release info", () => {
    const item = release();
    const parsed = parseSearchQuery(
      "res:1080p codec:x265 audio:dual seeders:>=30 size:>1GB is:trusted",
    );

    expect(matchesSearchQuery(item, parseReleaseInfo(item.title), parsed)).toBe(true);
  });

  it("rejects excluded terms and failed constraints", () => {
    const item = release({ title: "[BadGroup] Frieren - 12 (720p) [x264]" });
    const info = parseReleaseInfo(item.title);

    expect(matchesSearchQuery(item, info, parseSearchQuery("frieren -badgroup"))).toBe(false);
    expect(matchesSearchQuery(item, info, parseSearchQuery("frieren res:1080p"))).toBe(false);
    expect(matchesSearchQuery(item, info, parseSearchQuery("frieren seeds:<10"))).toBe(false);
    expect(matchesSearchQuery(item, info, parseSearchQuery("frieren is:hdr"))).toBe(false);
  });

  it("filters on year, season, episode and group operators", () => {
    const item = release({ title: "Show.2024.S02E05.1080p.WEB-DL.x264-GROUP" });
    const info = parseReleaseInfo(item.title);

    expect(
      matchesSearchQuery(item, info, parseSearchQuery("year:2024 season:2 ep:5 group:group")),
    ).toBe(true);
    expect(matchesSearchQuery(item, info, parseSearchQuery("season:3"))).toBe(false);
  });
});
