import { expect, it } from "vite-plus/test";

import {
  activeCatalogFilterCount,
  isExclusiveFilterKey,
  setExclusiveFilter,
} from "@/lib/manga/catalogFilters.utils";

it("counts every active catalog filter group", () => {
  expect(activeCatalogFilterCount({})).toBe(0);
  expect(
    activeCatalogFilterCount({
      statuses: ["1"],
      genres: ["32"],
      genresExclude: ["33"],
      tags: ["304"],
      tagsExclude: ["305"],
      yearMin: 2010,
      ratingMax: 9.5,
    })
  ).toBe(7);
});

it("keeps include and exclude genre sets disjoint", () => {
  const filters = setExclusiveFilter({ genresExclude: ["32", "33"] }, "genres", ["32"]);

  expect(filters.genres).toEqual(["32"]);
  expect(filters.genresExclude).toEqual(["33"]);
});

it("keeps include and exclude tag sets disjoint", () => {
  const withTag = setExclusiveFilter({ tagsExclude: ["304"] }, "tags", ["304"]);

  expect(withTag.tags).toEqual(["304"]);
  expect(withTag.tagsExclude).toEqual([]);

  const excluded = setExclusiveFilter(withTag, "tagsExclude", ["304"]);

  expect(excluded.tags).toEqual([]);
  expect(excluded.tagsExclude).toEqual(["304"]);
});

it("recognizes only paired filter keys", () => {
  expect(isExclusiveFilterKey("genres")).toBe(true);
  expect(isExclusiveFilterKey("tagsExclude")).toBe(true);
  expect(isExclusiveFilterKey("statuses")).toBe(false);
});
