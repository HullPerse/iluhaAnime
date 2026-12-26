import { expect, it } from "vite-plus/test";

import { EXPANDED_SEARCH_MAX, SOURCE_PREVIEW_SIZE } from "@/config/manga/search.config";
import { expandedMangaSearchLimit } from "@/lib/manga/searchFill.utils";

it("keeps at least the preview row for a tiny window", () => {
  expect(expandedMangaSearchLimit(320, 240)).toBe(SOURCE_PREVIEW_SIZE);
});

it("fills a typical window with whole rows", () => {
  expect(expandedMangaSearchLimit(1440, 900)).toBe(28);
  expect(expandedMangaSearchLimit(1920, 1080)).toBe(55);
});

it("caps a very large window instead of requesting the whole catalog", () => {
  expect(expandedMangaSearchLimit(3840, 2160)).toBe(EXPANDED_SEARCH_MAX);
});
