import { useCell, useDerived } from "@hullperse/hp_utils/react";

import { videoFadeOpacity } from "@/lib/player/fade.utils";
import { playbackAtoms, playbackIsLive, playerAtoms } from "@/store/player.store";
import { usePlayerFade } from "@/hooks/player/fade.hook";

export function PlayerFadeOverlay({ hasNext }: { hasNext: boolean }) {
  usePlayerFade(hasNext);
  const settings = useCell(playerAtoms.settings);
  const timePos = useCell(playbackAtoms.timePos);
  const duration = useCell(playbackAtoms.duration);
  const live = useDerived(playbackIsLive);
  const paused = useCell(playbackAtoms.paused);
  const eofMode = useCell(playerAtoms.eofMode);
  const opacity = videoFadeOpacity({
    timePos,
    duration,
    fadeSeconds: live ? 0 : settings.fadeSeconds,
    paused,
    eofMode,
    hasNext,
  });

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 bg-black"
      style={{ opacity }}
    />
  );
}
