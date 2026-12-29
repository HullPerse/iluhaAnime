import { useEffect } from "react";

import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { markCacheReady } from "@/lib/core/system/signals.utils";
import {
  clearSearchAnimeIndex,
  hydrateSearchLearning,
  searchAtoms,
  subscribeSearch,
} from "@/store/search.store";
import { settingsAtoms } from "@/store/settings.store";
import type { TabId } from "@/types/ui/settings";

export function useSearchEffects({
  isOnline,
  goToTab,
}: {
  isOnline: boolean;
  goToTab: (tab: TabId) => void;
}) {
  useEffect(() => {
    if (!isOnline) return;
    const current = searchAtoms.crossSearchQuery.get();

    if (current) goToTab("search");
    let previousCross = current;

    return subscribeSearch(() => {
      const next = searchAtoms.crossSearchQuery.get();

      if (next && next !== previousCross) goToTab("search");
      previousCross = next;
    });
  }, [isOnline, goToTab]);

  useEffect(() => {
    if (!isOnline) return;
    const current = searchAtoms.anilistSearchQuery.get();

    if (current && settingsAtoms.anilistTabEnabled.get()) goToTab("anilist");
    let previousAnilist = current;

    return subscribeSearch(() => {
      const next = searchAtoms.anilistSearchQuery.get();

      if (next && next !== previousAnilist) {
        if (!settingsAtoms.anilistTabEnabled.get()) return;
        goToTab("anilist");
      }

      previousAnilist = next;
    });
  }, [isOnline, goToTab]);

  useEffect(() => {
    clearSearchAnimeIndex();
    hydrateSearchLearning().catch((error) => reportBackgroundError("learning.hydrate", error));
    markCacheReady();
  }, []);
}
