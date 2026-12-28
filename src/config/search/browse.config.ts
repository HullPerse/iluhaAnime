import { createMatch } from "@hullperse/hp_utils/match";
import type { BrowseTab } from "@/types/anilist/anilist";
import type { TranslationKey } from "@/types/core/i18n";

export const BROWSE_TABS: { id: BrowseTab; key: TranslationKey }[] = [
  { id: "popular", key: "anilist.browse.popular" },
  { id: "trending", key: "anilist.browse.trending" },
  { id: "top", key: "anilist.browse.top" },
];

export const getBrowseSort = createMatch<BrowseTab>().exhaustive<Record<BrowseTab, string[]>>({
  popular: ["POPULARITY_DESC"],
  trending: ["TRENDING_DESC"],
  top: ["SCORE_DESC"],
});
