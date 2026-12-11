import { useEffect, useRef } from "react";
import { useCell, useDerived } from "@hullperse/hp_utils/react";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";

import { audioFadeFilter } from "@/lib/player/fade.utils";
import { setMpvProperty } from "@/lib/player/playback.utils";
import { playbackAtoms, playbackIsLive, playerAtoms } from "@/store/player.store";

/** Keep one audio chain for normalization and both ends of the current file. */
export function usePlayerFade(hasNext: boolean): void {
  const settings = useCell(playerAtoms.settings);
  const hasFile = useCell(playbackAtoms.hasFile);
  const path = useCell(playbackAtoms.path);
  const duration = useCell(playbackAtoms.duration);
  const live = useDerived(playbackIsLive);
  const eofMode = useCell(playerAtoms.eofMode);
  const pendingRef = useRef<Promise<void> | null>(null);
  const filter = audioFadeFilter(settings.loudnorm, {
    seconds: live ? 0 : settings.fadeSeconds,
    duration,
    fadeOut: hasNext && eofMode === "next",
  });

  useEffect(() => {
    if (!hasFile || !path) return;
    let active = true;
    pendingRef.current = (pendingRef.current ?? Promise.resolve())
      .then(async () => {
        if (!active || playbackAtoms.path.get() !== path) return undefined;
        await setMpvProperty("af", filter);

        return undefined;
      })
      .catch((error: unknown) => reportBackgroundError("player.fade", error));

    return () => {
      active = false;
    };
  }, [hasFile, path, filter]);
}
