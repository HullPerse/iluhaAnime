import { useCallback, memo } from "react";

import type { MangaHit, MangaSource } from "@/api/manga.api";
import { useMangaLibraryEntry, useMangaStatus } from "@/hooks/manga/index.context";
import { MangaCardMenu } from "@/routes/components/manga/card/menu.card";
import { MangaCard } from "@/routes/components/manga/card/tile.card";
import { mangaDetail } from "@/store/manga.store";

export const MangaResultCard = memo(function MangaResultCard({
  source,
  hit,
  chapters,
}: {
  source: MangaSource;
  hit: MangaHit;
  chapters: number | null | undefined;
}) {
  const entry = useMangaLibraryEntry(source, hit.id);
  const status = useMangaStatus(entry?.status);
  const handleOpen = useCallback<() => void>(() => {
    mangaDetail.set({ source, id: hit.id, title: hit.title });
  }, [hit.id, hit.title, source]);

  return (
    <MangaCardMenu source={source} hit={hit}>
      <MangaCard
        novel={source === "ranobelib"}
        title={hit.title}
        cover={hit.cover}
        mosaic={hit.suggestive}
        entry={entry}
        status={status}
        publicationStatus={hit.status}
        chapters={chapters}
        onOpen={handleOpen}
      />
    </MangaCardMenu>
  );
});
