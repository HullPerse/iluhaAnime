import { createMatch } from "@hullperse/hp_utils/match";
import type { AnimeDetailWidth } from "@/types/core/detail";

export const ANILIST_SIMILAR_LIMIT = 8;

export const getAnilistDetailWidthClass = createMatch<AnimeDetailWidth>().exhaustive({
  default: "min-w-2xl",
  wide: "min-w-4xl max-w-[92%]",
});

export const ANILIST_SIMILAR_SCROLL_STEP = 336;
