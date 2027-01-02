import { useMemo, type ReactNode } from "react";
import { useCell } from "@hullperse/hp_utils/react";

import { CoverSharedContext } from "@/hooks/search/cover.context";
import { coverProfileMap } from "@/lib/core/graphics/cover.utils";
import { coverCorrectionsAtoms } from "@/store/cover.store";
import { searchAtoms } from "@/store/search.store";
import { settingsAtoms } from "@/store/settings.store";
import type { CoverProfile } from "@/types/core/cover";
import type { CoverSharedData } from "@/types/search/cover";

export function SearchCoverProvider({ children }: { children: ReactNode }) {
  const overrides = useCell(coverCorrectionsAtoms.overrides);
  const rejections = useCell(coverCorrectionsAtoms.rejections);
  const aliases = useCell(coverCorrectionsAtoms.aliases);
  const animeIndex = useCell(searchAtoms.animeIndex);
  const sourceProxies = useCell(settingsAtoms.searchProxyUrls);
  const coverMode = useCell(settingsAtoms.torrentCoverMode);
  const profileById = useMemo<ReadonlyMap<number, CoverProfile>>(
    () => coverProfileMap(animeIndex),
    [animeIndex],
  );
  const value = useMemo<CoverSharedData>(
    () => ({ overrides, rejections, aliases, animeIndex, sourceProxies, coverMode, profileById }),
    [overrides, rejections, aliases, animeIndex, sourceProxies, coverMode, profileById],
  );

  return <CoverSharedContext.Provider value={value}>{children}</CoverSharedContext.Provider>;
}
