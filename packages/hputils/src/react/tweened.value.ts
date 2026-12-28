import { useEffect, useRef, useState } from "react";

import { createAnimationLoop } from "../interval/interval.ts";

/** Eases a number toward `target` over `durationMs`; zero duration snaps immediately. */
export function useTweenedValue(target: number, durationMs: number): number {
  const instant = durationMs <= 0 || !Number.isFinite(target);
  const [tweened, setTweened] = useState<number>(target);
  const fromRef = useRef<number>(target);
  useEffect(() => {
    if (instant) {
      fromRef.current = target;

      return;
    }
    const from = fromRef.current;
    if (from === target) {
      setTweened(from);

      return;
    }
    const startedAt = performance.now();
    const loop = createAnimationLoop((now) => {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      const next = from + (target - from) * progress;
      fromRef.current = next;
      setTweened(next);
      if (progress >= 1) loop.cancel();
    });

    return () => loop.cancel();
  }, [target, durationMs, instant]);

  return instant ? target : tweened;
}
