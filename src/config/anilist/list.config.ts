import { createMatch } from "@hullperse/hp_utils/match";
import type { AniListSort } from "@/types/anilist/anilist";

export const ANILIST_SCROLL_HEADER_ESTIMATE = 24;
export const ANILIST_SCROLL_ROW_ESTIMATE = 144;

export const listSortKeys: AniListSort["key"][] = [
  "title",
  "score",
  "myScore",
  "progress",
  "completed",
  "release",
  "status",
];

export const getDefaultListSortDir = createMatch<AniListSort["key"]>().exhaustive({
  title: "asc",
  score: "desc",
  myScore: "desc",
  progress: "desc",
  completed: "desc",
  release: "desc",
  status: "asc",
}) satisfies (key: AniListSort["key"]) => AniListSort["dir"];
