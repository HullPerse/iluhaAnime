import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback } from "react";

import { attempt } from "@hullperse/hp_utils/attempt";
import type { SearchQueryController } from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";
import { SearchResultList } from "@/routes/components/search/default/list.search";

function ModernResultsList({ controller }: { controller: SearchQueryController }) {
  const {
    displayItems,
    resultSource,
    source,
    loadingMagnet,
    copyMagnetFor,
    openMagnetFor,
    downloadMagnetFor,
    setSelectedTorrent,
  } = controller;
  const resolvedSource = resultSource ?? source;
  const handleOpenLink = useCallback<(item: Anime) => Promise<void>>(async (item: Anime) => {
    const [, error] = await attempt(openUrl(item.link));

    if (error) console.warn("openUrl failed", error);
  }, []);
  const handleOpenDetails = useCallback<(item: Anime) => void>(
    (item: Anime) => setSelectedTorrent({ item, source: resolvedSource }),
    [resolvedSource, setSelectedTorrent],
  );

  if (!displayItems || displayItems.length === 0) return null;

  return (
    <SearchResultList
      items={displayItems}
      source={resolvedSource}
      loadingMagnet={loadingMagnet}
      onCopyMagnet={copyMagnetFor}
      onOpenMagnet={openMagnetFor}
      onDownload={downloadMagnetFor}
      onOpenLink={handleOpenLink}
      onOpenDetails={handleOpenDetails}
    />
  );
}

export default ModernResultsList;
