import { createMatch } from "@hullperse/hp_utils/match";
import type { WatcherDelay } from "@/types/ui/settings";

export const getWatcherDebounceMs = createMatch<WatcherDelay>().exhaustive({
  fast: 400,
  calm: 1500,
});
