import { useEffect, useState } from "react";
import { attemptSync } from "@hullperse/hp_utils/attempt";

import { paintBlurMask } from "@/lib/core/graphics/annotation.draw.utils";
import { hasBlur } from "@/lib/core/graphics/annotation.utils";
import type { StageMaskOptions } from "@/types/ui/screenshot/stage";

export function useStageMask({ maskRef, items }: StageMaskOptions) {
  const [maskUrl, setMaskUrl] = useState<string | null>(null);

  useEffect(() => {
    const mask = maskRef.current;

    if (!mask) return;
    paintBlurMask(mask.getContext("2d") ?? null, items);

    if (!hasBlur(items)) {
      setMaskUrl(null);

      return;
    }

    const [url] = attemptSync(() => mask.toDataURL("image/png"));
    setMaskUrl(url);
  }, [items, maskRef, setMaskUrl]);

  return { maskUrl };
}
