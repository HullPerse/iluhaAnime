import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { mangaLibraryKey } from "@/api/manga.api";
import type { MangaHit, MangaSource } from "@/api/manga.api";
import ContextMenu from "@/components/shared/context.menu.component";
import { useI18n } from "@/hooks/i18n.hook";
import {
  useMangaLibraryEntry,
  useMangaLibraryReady,
  useMangaStatuses,
} from "@/hooks/manga/index.context";
import { showError } from "@/lib/core/ui/notification.utils";
import { applyLibraryChange } from "@/lib/manga/library.change.utils";
import { MangaCardMenuContent } from "@/routes/components/manga/card/content.menu.card";
import type { LibraryChange } from "@/types/manga/library";

export function MangaCardMenu({
  source,
  hit,
  children,
}: {
  source: MangaSource;
  hit: MangaHit;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const client = useQueryClient();
  const item = useMangaLibraryEntry(source, hit.id);
  const ready = useMangaLibraryReady();
  const statuses = useMangaStatuses();
  const change = useMutation({
    scope: { id: `manga-library:${source}:${hit.id}` },
    mutationFn: (action: LibraryChange) =>
      applyLibraryChange(
        action,
        { source, hit, unread: item?.unread ?? hit.chapters ?? 0 },
        item?.id,
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: mangaLibraryKey }),
    onError: () => showError(t("common.error"), t("manga.library.failed")),
  });

  return (
    <ContextMenu
      content={
        <MangaCardMenuContent
          source={source}
          hit={hit}
          item={item}
          ready={ready}
          statuses={statuses}
          pending={change.isPending}
          change={change.mutate}
        />
      }
    >
      {children}
    </ContextMenu>
  );
}
