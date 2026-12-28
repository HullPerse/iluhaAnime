import { useEffect, useState } from "react";

import { fetchVideoCard, getCachedCard } from "@/lib/core/player/card.cache.utils";
import type { CardArt } from "@/types/core/card.cache";
import { ignore } from "@/lib/core/shared/promise.utils";

export function useCardArt(path: string, visible: boolean): CardArt | null {
  const [art, setArt] = useState<CardArt | null>(() => getCachedCard(path));

  useEffect(() => {
    if (!visible || !path) return;
    const cached = getCachedCard(path);

    if (cached) {
      setArt(cached);

      return;
    }

    let disposed = false;
    ignore(
      fetchVideoCard(path).then((card) => {
        if (!disposed && card) setArt(card);

        return null;
      }),
    );

    return () => {
      disposed = true;
    };
  }, [path, visible]);

  return art;
}
