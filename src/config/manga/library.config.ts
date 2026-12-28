import { createMatch } from "@hullperse/hp_utils/match";

export const sortKeys: readonly ["lastRead", "updated", "title", "chapters", "progress"] = [
  "lastRead",
  "updated",
  "title",
  "chapters",
  "progress",
];

export const getMangaLibrarySortLabel = createMatch<(typeof sortKeys)[number]>().exhaustive({
  progress: "manga.library.sort.progress",
  lastRead: "manga.library.sort.lastRead",
  updated: "manga.library.sort.updated",
  title: "anilist.sort.title",
  chapters: "manga.library.sort.chapters",
});
