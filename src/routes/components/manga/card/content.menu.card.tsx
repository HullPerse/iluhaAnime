import { BookOpen, Library, Play, Star, Tags, Trash2 } from "lucide-react";
import { useEffect } from "react";

import { UNASSIGNED_STATUS } from "@/api/manga.api";
import type { LibraryCopy, MangaHit, MangaSource, MangaStatus } from "@/api/manga.api";
import { MenuEntries } from "@/components/shared/context.menu/menu.entries.context.menu";
import { useI18n } from "@/hooks/i18n.hook";
import { useEnsureMangaHistory, useMangaHistoryEntry } from "@/hooks/manga/index.context";
import { mangaStatusColor } from "@/lib/manga/status.color.utils";
import { FavouriteStar } from "@/routes/components/manga/card/favourite.star.card";
import { mangaDetail } from "@/store/manga.store";
import { settingsAtoms } from "@/store/settings.store";
import type { LibraryChange } from "@/types/manga/library";
import type { ContextMenuEntry } from "@/types/ui/context.menu";

function menuEntries({
  source,
  hit,
  item,
  last,
  ready,
  statuses,
  pending,
  change,
}: {
  source: MangaSource;
  hit: MangaHit;
  item: LibraryCopy | undefined;
  last: { chapterId: string; chapterKey: string } | undefined;
  ready: boolean;
  statuses: readonly MangaStatus[];
  pending: boolean;
  change: (action: LibraryChange) => void;
}): ContextMenuEntry[] {
  const disabled = !ready || pending;
  const entries: ContextMenuEntry[] = [
    {
      kind: "item",
      id: "open",
      label: "manga.menu.open",
      icon: BookOpen,
      onSelect: () => mangaDetail.set({ source, id: hit.id, title: hit.title }),
    },
    {
      kind: "item",
      id: "resume",
      label: "manga.menu.resume",
      icon: Play,
      disabled: !last,
      onSelect: () => {
        if (last) {
          mangaDetail.set({
            source,
            id: hit.id,
            title: hit.title,
            chapterId: last.chapterId,
            chapterKey: last.chapterKey,
          });
        }
      },
    },
    {
      kind: "item",
      id: "save",
      label: item ? "manga.menu.remove" : "manga.menu.add",
      icon: item ? Trash2 : Library,
      variant: item ? "destructive" : "default",
      disabled,
      onSelect: () =>
        change({
          kind: "status",
          status: item ? "" : settingsAtoms.mangaLastStatus.get(),
        }),
    },
    {
      kind: "submenu",
      id: "status",
      label: "manga.library.status",
      icon: Tags,
      disabled,
      entries: statuses
        .filter((status) => status.id !== UNASSIGNED_STATUS)
        .map((status): ContextMenuEntry => ({
          kind: "item",
          id: status.id,
          label: "manga.library.status",
          rawText: status.label,
          color: mangaStatusColor(status.color),
          disabled: disabled || status.id === item?.status,
          onSelect: () => change({ kind: "status", status: status.id }),
        })),
    },
    {
      kind: "item",
      id: "favourite",
      label: item?.favourite ? "manga.menu.unfavourite" : "manga.menu.favourite",
      icon: item?.favourite ? FavouriteStar : Star,
      disabled: disabled || !item,
      onSelect: () => {
        if (item) {
          change({
            kind: "favourite",
            id: item.id,
            favourite: !item.favourite,
          });
        }
      },
    },
  ];
  const save = entries.splice(2, 1)[0];

  entries.splice(2, 0, { kind: "separator", id: "library-separator" });

  if (save) {
    if (item) entries.push({ kind: "separator", id: "remove-separator" }, save);
    else entries.splice(3, 0, save);
  }

  return entries;
}

export function MangaCardMenuContent({
  source,
  hit,
  item,
  ready,
  statuses,
  pending,
  change,
}: {
  source: MangaSource;
  hit: MangaHit;
  item: LibraryCopy | undefined;
  ready: boolean;
  statuses: readonly MangaStatus[];
  pending: boolean;
  change: (action: LibraryChange) => void;
}) {
  const { t } = useI18n();
  const last = useMangaHistoryEntry(source, hit.id);
  const ensureHistory = useEnsureMangaHistory();

  useEffect(() => {
    ensureHistory();
  }, [ensureHistory]);

  return (
    <MenuEntries
      entries={menuEntries({ source, hit, item, last, ready, statuses, pending, change })}
      t={t}
    />
  );
}
