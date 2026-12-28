import { useMemo } from "react";

import { useCell } from "@hullperse/hp_utils/react";
import { anilistProgOverride } from "@/store/anilist.progress.store";
import type { AnilistProgOverride } from "@/types/anilist/anilist.progress";

export function useProgressOverride(mediaId: number): AnilistProgOverride | null {
  const cell = useMemo<import("@/types/core/signal").Cell<AnilistProgOverride | null>>(
    () => anilistProgOverride.cellFor(mediaId),
    [mediaId],
  );

  return useCell(cell);
}
