import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useOnlineStatus } from "@/hooks/network.hook";
import { catalogBrowseQuery } from "@/lib/manga/catalog.browse.utils";
import type { MangaCatalogLocation } from "@/types/manga/catalog";

const PREFETCH_DELAY_MS = 500;

export function useCatalogPrefetch(
  { source, query, page, filters }: MangaCatalogLocation,
  nsfw: boolean,
  showRx: boolean,
  hasNext: boolean,
) {
  const client = useQueryClient();
  const online = useOnlineStatus();

  useEffect(() => {
    if (!hasNext || !online || page >= 1000) return;

    const timer = window.setTimeout(() => {
      if (document.visibilityState === "hidden") return;
      client.prefetchQuery(catalogBrowseQuery(source, query, page + 1, filters, nsfw, showRx));
    }, PREFETCH_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [client, filters, hasNext, nsfw, online, page, query, showRx, source]);
}
