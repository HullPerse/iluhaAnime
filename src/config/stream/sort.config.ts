import { createMatch } from "@hullperse/hp_utils/match";
import type { TranslationKey } from "@/lib/locale/i18n.utils";
import type { StreamSortBy } from "@/types/player/stream";

export const SORT_KEYS = [
  { key: "views", labelKey: "stream.sort.popular" },
  { key: "created_at", labelKey: "stream.sort.latest" },
  { key: "rating_score", labelKey: "stream.filters.sort.rating" },
  { key: "name", labelKey: "stream.filters.sort.name" },
] satisfies readonly { key: StreamSortBy; labelKey: TranslationKey }[];

export const getStreamSortDefaultDir = createMatch<StreamSortBy>().exhaustive({
  views: "desc",
  created_at: "desc",
  rating_score: "desc",
  name: "asc",
});

export const STREAM_SORT_CYCLE: readonly StreamSortBy[] = SORT_KEYS.map(({ key }) => key);
