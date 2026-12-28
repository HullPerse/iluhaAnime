import { useEffect, useState } from "react";

import { SOURCE_PREVIEW_SIZE } from "@/config/manga/search.config";
import { expanMangaSearchLimit } from "@/lib/manga/search.fill.utils";

function useViewportSize(): { width: number; height: number } {
  const [size, setSize] = useState<{ width: number; height: number }>(() =>
    typeof window === "undefined" ? { width: 0, height: 0 } : viewportSize(),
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

export function useMangaSearchLimit(expanded: boolean): number {
  const viewport = useViewportSize();

  return expanded ? expanMangaSearchLimit(viewport.width, viewport.height) : SOURCE_PREVIEW_SIZE;
}
