import { useCallback } from "react";

import { downloadMagnet } from "@/lib/torrent/magnet.utils";
import type { MagnetDownloadOptions } from "@/types/search/query/controls";
import type { Anime } from "@/types/torrent/torrent";

export function useMagnetDownload({
  magnetsRef,
  setMagnets,
  setLoadingMagnet,
  resultSourceRef,
  sourceRef,
}: MagnetDownloadOptions) {
  const downloadMagnetFor = useCallback<(item: Anime) => Promise<void>>(
    (item: Anime) =>
      downloadMagnet(
        item,
        magnetsRef.current,
        setMagnets,
        setLoadingMagnet,
        resultSourceRef.current ?? sourceRef.current,
      ),
    [sourceRef, resultSourceRef, magnetsRef, setMagnets, setLoadingMagnet],
  );

  return { downloadMagnetFor };
}
