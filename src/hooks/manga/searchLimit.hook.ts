import { useEffect, useState } from "react";

import { SOURCE_PREVIEW_SIZE } from "@/config/manga/search.config";
import { expandedMangaSearchLimit } from "@/lib/manga/searchFill.utils";

function useViewportSize(): { width: number; height: number } {
  const [size, setSize] = useState<{ width: number; height: number }>(() =>
    typeof window === "undefined" ? { width: 0, height: 0 } : viewportSize()
  );

  useEffect(() => {
    const update = () =>
      setSize((current) => {
        const next = viewportSize();

        return current.width === next.width && current.height === next.height ? current : next;
      });

    update();
    window.addEventListener("resize", update);

    return () => window.removeEventListener("resize", update);
  }, []);

  return size;
}

function viewportSize(): { width: number; height: number } {
  return { width: window.innerWidth, height: window.innerHeight };
}

/** Preview keeps a short row; expanded search requests enough cards to fill the window. */
export function useMangaSearchLimit(expanded: boolean): number {
  const viewport = useViewportSize();

  return expanded ? expandedMangaSearchLimit(viewport.width, viewport.height) : SOURCE_PREVIEW_SIZE;
}
