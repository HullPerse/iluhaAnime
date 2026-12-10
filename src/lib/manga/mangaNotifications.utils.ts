import type { LibraryCopy } from "@/api/manga.api";
import { translate as t } from "@/lib/locale/i18n.utils";

export interface MangaChapterUpdate {
  title: string;
  count: number;
}

export interface MangaChapterSummary {
  title: string | null;
  count: number;
}

export interface MangaUpdateNotification {
  newChapters: number;
  statusChange: [string, string] | null;
}

export interface MangaRefreshEvent {
  item: Pick<LibraryCopy, "id" | "title" | "status">;
  notification: MangaUpdateNotification;
}

export interface MangaUpdateNotice {
  title: string;
  message: string;
  eventKey: string;
}

const SUMMARY_THRESHOLD = 5;

export function groupMangaChapterUpdates(updates: MangaChapterUpdate[]): MangaChapterSummary[] {
  if (updates.length <= SUMMARY_THRESHOLD) return updates;

  return [
    {
      title: null,
      count: updates.reduce((total, update) => total + update.count, 0),
    },
  ];
}

/**
 * Builds the notifications for one refresh pass. A publication-status change is
 * reported for every title; new chapters only for titles whose library status
 * the user allowed, and they are grouped when the pass finds many of them.
 */
export function mangaRefreshNotices(
  events: readonly MangaRefreshEvent[],
  notifyStatuses: readonly string[],
  pollId: number
): MangaUpdateNotice[] {
  const allowed = new Set(notifyStatuses);
  const notices: MangaUpdateNotice[] = [];
  const chapters: MangaChapterUpdate[] = [];

  for (const { item, notification } of events) {
    if (notification.statusChange) {
      const [previous, current] = notification.statusChange;
      notices.push({
        title: t("manga.notification.status"),
        message: t("manga.notification.status.body", { title: item.title, previous, current }),
        eventKey: `manga:status:${item.id}:${pollId}`,
      });
    }

    if (notification.newChapters > 0 && allowed.has(item.status))
      chapters.push({ title: item.title, count: notification.newChapters });
  }

  for (const [index, update] of groupMangaChapterUpdates(chapters).entries()) {
    notices.push({
      title: t("manga.notification.chapters"),
      message:
        update.title === null
          ? t("manga.notification.chapters.summary", { count: update.count })
          : t("manga.notification.chapters.title", { title: update.title, count: update.count }),
      eventKey: `manga:chapters:${pollId}:${index}`,
    });
  }

  return notices;
}
