import { translate as t } from "@/lib/locale/i18n.utils";
import { addNotification } from "@/store/notification.store";
import { settingsAtoms } from "@/store/settings.store";
import type { MangaRefreshEvent, MangaUpdateNotice } from "@/types/manga/library";

const SUMMARY_THRESHOLD = 5;

function groupChapterUpdates(updates: { title: string; count: number }[]) {
  if (updates.length <= SUMMARY_THRESHOLD) return updates;

  return [
    {
      title: null,
      count: updates.reduce((total, update) => total + update.count, 0),
    },
  ];
}

function mangaRefreshNotices(
  events: readonly MangaRefreshEvent[],
  notifyStatuses: readonly string[],
  pollId: number,
): MangaUpdateNotice[] {
  const allowed = new Set(notifyStatuses);
  const notices: MangaUpdateNotice[] = [];
  const chapters: { title: string; count: number }[] = [];

  for (const { item, notification } of events) {
    if (notification.statusChange) {
      const [previous, current] = notification.statusChange;
      notices.push({
        title: t("manga.notification.status"),
        message: t("manga.notification.status.body", { title: item.title, previous, current }),
        eventKey: `manga:status:${item.id}:${pollId}`,
      });
    }

    if (notification.newChapters > 0 && allowed.has(item.status)) {
      chapters.push({ title: item.title, count: notification.newChapters });
    }
  }

  for (const [index, update] of groupChapterUpdates(chapters).entries()) {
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

/** Publishes all status changes and groups chapter notices for allowed library statuses. */
export function publishRefresh(events: readonly MangaRefreshEvent[], pollId: number) {
  const statuses = settingsAtoms.mangaNotifyStatuses.get();

  for (const notice of mangaRefreshNotices(events, statuses, pollId)) {
    addNotification(notice.title, "info", notice.message, notice.eventKey);
  }
}
