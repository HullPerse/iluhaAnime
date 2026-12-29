import { describe, expect, it } from "vite-plus/test";

import { buildSearchSubmission, parseSearchQuery } from "@/lib/search/query.parse.utils";
import {
  findInvalidTorrentTag,
  parseTorrentTags,
  torrentTagsToFilters,
} from "@/lib/torrent/torrent.tags.utils";

describe("search/query parser", () => {
  it("parses terms, quoted phrases and exclusions", () => {
    const parsed = parseSearchQuery('"Frieren: Beyond" -ova frieren -"bad group"');

    expect(parsed.terms).toEqual(["Frieren: Beyond", "frieren"]);
    expect(parsed.excluded).toEqual(["ova", "bad group"]);
    expect(parsed.text).toBe("Frieren: Beyond frieren");
  });

  it("supports colon and equals operator syntax", () => {
    const parsed = parseSearchQuery(
      "frieren res:1080p codec=hevc lang:ru seeders:>10 size:<2GB is:trusted year>=2020",
    );

    expect(parsed.text).toBe("frieren");
    expect(parsed.operators.map((operator) => [operator.key, operator.op, operator.value])).toEqual(
      [
        ["res", "=", "1080p"],
        ["codec", "=", "hevc"],
        ["lang", "=", "ru"],
        ["seeders", ">", "10"],
        ["size", "<", "2GB"],
        ["is", "=", "trusted"],
        ["year", ">=", "2020"],
      ],
    );
  });

  it("maps filter tags and strips them from the display query", () => {
    const submission = buildSearchSubmission("frieren res:1080p seeds>=10 -cam");

    expect(submission.serverQuery).toBe("frieren");
    expect(submission.displayQuery).toBe("frieren -cam");
    expect(submission.filters).toEqual({ minSeeders: 10, quality: "1080p" });
    expect(submission.source).toBeNull();
  });

  it("maps a source tag to source selection without polling the text", () => {
    const submission = buildSearchSubmission("frieren source:nyaa");

    expect(submission.source).toBe("nyaa");
    expect(submission.serverQuery).toBe("frieren");
    expect(submission.displayQuery).toBe("frieren");
    expect(submission.filters).toEqual({});
  });

  it("keeps invalid known tags in the search text", () => {
    expect(findInvalidTorrentTag("frieren quality=4d")).toEqual({
      key: "quality",
      raw: "quality=4d",
    });
    const parsed = parseSearchQuery("frieren quality=4d");

    expect(parsed.operators).toEqual([]);
    expect(parsed.text).toBe("frieren quality=4d");
    expect(parseTorrentTags("frieren quality=4d").cleanQuery).toBe("frieren quality=4d");
  });

  it("parses quoted group values and rejects unknown keys", () => {
    const parsed = parseSearchQuery('group:"foo bar" unknown:1');
    const mapped = torrentTagsToFilters(parsed.operators);

    expect(parsed.operators.map((operator) => [operator.key, operator.value])).toEqual([
      ["group", "foo bar"],
    ]);
    expect(mapped.filters).toEqual({});
  });

  it("converts size constraints to MiB bounds", () => {
    const parsed = parseSearchQuery("size:<2GB");

    expect(torrentTagsToFilters(parsed.operators).filters).toEqual({ sizeMax: 2048 });
  });
});
