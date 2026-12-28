import { createMatch } from "@hullperse/hp_utils/match";
import type { SpotlightKind } from "@/types/anilist/anilist.ui";

export const SPOTLIGHT_KINDS: SpotlightKind[] = ["day", "week", "month"];

export const getSpotlightLabel = createMatch<SpotlightKind>().exhaustive({
  day: "anilist.spotlight.day",
  week: "anilist.spotlight.week",
  month: "anilist.spotlight.month",
});

export const SPOTLIGHT_REFRESH_TICK_MS = 60_000;
