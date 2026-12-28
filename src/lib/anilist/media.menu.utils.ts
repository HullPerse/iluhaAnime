import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  BookOpen,
  Clipboard,
  ExternalLink,
  Film,
  Heart,
  List,
  Play,
  Search,
  Star,
  Tags,
  Trash2,
} from "lucide-react";
import { listStatusOptions } from "@/config/system/labels.config";
import { mangaListStatuses } from "@/config/manga/tracking.config";
import { scoreOptions, usesNumericInput } from "@/lib/anilist/anilist.score.utils";
import { getStatusColor } from "@/lib/anilist/entries.utils";
import { buildAnimeLink } from "@/lib/core/system/deeplink.utils";
import { formatErrorDetail, showError } from "@/lib/core/ui/notification.utils";
import { toLocaleKey } from "@/lib/locale/key.utils";
import { searchLocalManga } from "@/store/manga.store";
import { setCrossSearchQuery } from "@/store/search.store";
import { patchSettings } from "@/store/settings.store";
import { submitStreamSearch } from "@/store/stream.store";
import type { AniListId } from "@/types/core/types";
import type { ContextMenuEntry } from "@/types/ui/context.menu";
import type { MenuEntriesContext } from "@/types/anilist/media.menu";
import type { TranslationKey } from "@/types/core/i18n";

function run(action: () => Promise<unknown>, context: MenuEntriesContext) {
  action().catch((error: unknown) =>
    showError(context.t("common.error"), formatErrorDetail(error)),
  );
}

async function searchTab(manga: boolean, title: string) {
  const { router } = await import("@/routes/__root");

  if (manga) {
    patchSettings({ mangaTabEnabled: true });
    searchLocalManga(title);
  } else {
    patchSettings({ streamTabEnabled: true });
    submitStreamSearch(title);
  }

  await router.navigate({ to: manga ? "/manga" : "/stream" });
}

function navigationEntries(context: MenuEntriesContext): ContextMenuEntry[] {
  const { media, manga, onOpen } = context;
  const entries: ContextMenuEntry[] = [
    {
      kind: "item",
      id: "open",
      label: "anilist.menu.open",
      icon: BookOpen,
      disabled: !onOpen,
      onSelect: () => onOpen?.(),
    },
  ];

  if (manga) {
    entries.push({
      kind: "item",
      id: "find-manga",
      label: "anilist.menu.find.manga",
      disabled: !media.title,
      icon: Search,
      onSelect: () => run(() => searchTab(true, media.title), context),
    });
  } else {
    entries.push(
      {
        kind: "item",
        id: "torrent",
        label: "anilist.menu.find.torrent",
        disabled: !media.title,
        icon: Search,
        onSelect: () => setCrossSearchQuery(media.title),
      },
      {
        kind: "item",
        id: "stream",
        label: "anilist.menu.find.stream",
        disabled: !media.title,
        icon: Film,
        onSelect: () => run(() => searchTab(false, media.title), context),
      },
    );
  }

  return entries;
}

function progressEntries({
  entry,
  manga,
  total,
  save,
  edit,
}: MenuEntriesContext): ContextMenuEntry[] {
  const progress = entry?.progress ?? 0;
  const entries: ContextMenuEntry[] = [
    {
      kind: "item",
      id: "plus",
      label: manga ? "anilist.menu.chapter.plus" : "anilist.menu.episode.plus",
      disabled: total !== null && progress >= total,
      onSelect: () => save({ progress: progress + 1 }),
    },
    {
      kind: "item",
      id: "minus",
      label: manga ? "anilist.menu.chapter.minus" : "anilist.menu.episode.minus",
      disabled: progress <= 0,
      onSelect: () => save({ progress: progress - 1 }),
    },
    {
      kind: "item",
      id: "set",
      label: "anilist.menu.progress.set",
      onSelect: () => edit("progress"),
    },
    {
      kind: "item",
      id: "all",
      label: manga ? "anilist.menu.chapters.all" : "anilist.menu.episodes.all",
      disabled: total === null || total <= 0 || progress >= total,
      onSelect: () => {
        if (total !== null) save({ progress: total });
      },
    },
  ];

  if (manga) {
    entries.push({
      kind: "item",
      id: "volumes",
      label: "anilist.menu.volumes",
      onSelect: () => edit("progressVolumes"),
    });
  }

  return entries;
}

function ratingEntries({ entry, format, save, edit, t }: MenuEntriesContext): ContextMenuEntry[] {
  if (usesNumericInput(format)) {
    return [
      {
        kind: "item",
        id: "score-input",
        label: "anilist.menu.score.set",
        onSelect: () => edit("score"),
      },
      {
        kind: "item",
        id: "score-clear",
        label: "anilist.menu.score.clear",
        onSelect: () => save({ score: 0 }),
      },
    ];
  }

  return scoreOptions(format).map(({ value, label }) => ({
    kind: "item",
    id: `score-${value}`,
    label: "anilist.menu.score",
    rawText: value ? label : t("anilist.menu.score.clear"),
    checked: Number(value) === (entry?.score ?? 0),
    onSelect: () => save({ score: Number(value) }),
  }));
}

function listEntries(context: MenuEntriesContext): ContextMenuEntry[] {
  const {
    manga,
    entry,
    disabled,
    customLists,
    loggedIn,
    favourite,
    favouriteKnown,
    save,
    onOpen,
    toggleFavourite,
  } = context;
  const statuses: readonly (readonly [string, TranslationKey])[] = manga
    ? mangaListStatuses
    : listStatusOptions.map(({ value, label }): readonly [string, TranslationKey] => [
        value,
        toLocaleKey(label),
      ]);
  const selectedLists = entry?.custom_lists ?? [];
  const selectedListSet = new Set(selectedLists);

  return [
    {
      kind: "submenu",
      id: "status",
      label: "anilist.menu.status",
      icon: Tags,
      disabled,
      entries: statuses.map(([status, label]) => ({
        kind: "item",
        id: status,
        label,
        color: getStatusColor(status),
        checked: entry?.list_status === status,
        disabled: entry?.list_status === status,
        onSelect: () => save({ status }),
      })),
    },
    {
      kind: "submenu",
      id: "progress",
      label: "anilist.menu.progress",
      icon: Play,
      disabled: disabled || !entry,
      entries: progressEntries(context),
    },
    {
      kind: "submenu",
      id: "score",
      label: "anilist.menu.score",
      icon: Star,
      disabled: disabled || !entry,
      entries: ratingEntries(context),
    },
    {
      kind: "submenu",
      id: "custom",
      label: "anilist.menu.custom",
      icon: List,
      disabled: disabled || !entry || !customLists.length,
      entries: customLists.map((name) => ({
        kind: "item",
        id: name,
        label: "anilist.menu.custom",
        rawText: name,
        checked: selectedListSet.has(name),
        onSelect: () =>
          save({
            customLists: selectedListSet.has(name)
              ? selectedLists.filter((item) => item !== name)
              : [...selectedLists, name],
          }),
      })),
    },
    {
      kind: "item",
      id: "manage",
      label: entry ? "anilist.controls.edit.list" : "anilist.controls.add.to.list",
      icon: List,
      disabled: !loggedIn || !onOpen,
      onSelect: () => onOpen?.(),
    },
    {
      kind: "item",
      id: "favourite",
      label: favourite ? "anilist.details.remove.fav" : "anilist.details.add.fav",
      icon: Heart,
      checked: favourite,
      disabled: disabled || !favouriteKnown,
      onSelect: toggleFavourite,
    },
  ];
}

function linkEntries(context: MenuEntriesContext): ContextMenuEntry[] {
  const { media, manga } = context;
  const website = `https://anilist.co/${manga ? "manga" : "anime"}/${media.id}`;
  const copy: ContextMenuEntry[] = [
    {
      kind: "item",
      id: "title",
      label: "anilist.menu.copy.title",
      disabled: !media.title,
      onSelect: () => run(() => writeText(media.title), context),
    },
    {
      kind: "item",
      id: "site",
      label: "anilist.menu.copy.site",
      onSelect: () => run(() => writeText(website), context),
    },
  ];

  if (!manga) {
    copy.push({
      kind: "item",
      id: "app",
      label: "anilist.details.copy.link",
      onSelect: () => run(() => writeText(buildAnimeLink(media.id as AniListId)), context),
    });
  }
  copy.push({
    kind: "item",
    id: "id",
    label: "anilist.menu.copy.id",
    onSelect: () => run(() => writeText(String(media.id)), context),
  });

  return [
    { kind: "submenu", id: "copy", label: "anilist.menu.copy", icon: Clipboard, entries: copy },
    {
      kind: "item",
      id: "site",
      label: "anilist.controls.open.site",
      icon: ExternalLink,
      onSelect: () => run(() => openUrl(website), context),
    },
  ];
}

export function mediaMenuEntries(context: MenuEntriesContext): ContextMenuEntry[] {
  const entries: ContextMenuEntry[] = [
    ...navigationEntries(context),
    { kind: "separator", id: "list-group" },
    ...listEntries(context),
    { kind: "separator", id: "links-group" },
    ...linkEntries(context),
  ];

  if (context.entry) {
    entries.push(
      { kind: "separator", id: "delete-group" },
      {
        kind: "item",
        id: "delete",
        label: "anilist.menu.delete",
        icon: Trash2,
        variant: "destructive",
        disabled: context.disabled,
        onSelect: context.confirmDelete,
      },
    );
  }

  return entries;
}
