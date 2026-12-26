import { describe, expect, it } from "vite-plus/test";

import { translate } from "@/lib/locale/i18n.utils";
import {
  groupMangaChapterUpdates,
  mangaRefreshNotices,
} from "@/lib/manga/mangaNotifications.utils";

const update = (id: string, title: string, status: string, newChapters: number) => ({
  item: { id, title, status },
  notification: { newChapters, statusChange: null },
});

describe("manga chapter notifications", () => {
  it("renders the count in the library summary", () => {
    expect(translate("manga.notification.chapters.summary", { count: 13 })).toBe(
      "Новых глав в библиотеке: 13"
    );
  });

  it("keeps five titles separate and sums chapters when a sixth title updates", () => {
    const five = Array.from({ length: 5 }, (_, index) => ({ title: String(index), count: 2 }));
    expect(groupMangaChapterUpdates([])).toEqual([]);
    expect(groupMangaChapterUpdates(five)).toEqual(five);
    expect(groupMangaChapterUpdates([...five, { title: "sixth", count: 3 }])).toEqual([
      { title: null, count: 13 },
    ]);
  });

  it("notifies about new chapters only for the allowed statuses", () => {
    const notices = mangaRefreshNotices(
      [update("a", "Alpha", "reading", 2), update("b", "Beta", "completed", 3)],
      ["reading"],
      7
    );

    expect(notices).toEqual([
      {
        title: "Новые главы манги",
        message: "Alpha - новых глав: 2",
        eventKey: "manga:chapters:7:0",
      },
    ]);
  });

  it("reports a publication status change regardless of the chapter setting", () => {
    const notices = mangaRefreshNotices(
      [
        {
          item: { id: "a", title: "Alpha", status: "planned" },
          notification: { newChapters: 0, statusChange: ["ongoing", "completed"] },
        },
      ],
      [],
      9
    );

    expect(notices).toEqual([
      {
        title: "Изменился статус публикации",
        message: "Alpha: ongoing -> completed",
        eventKey: "manga:status:a:9",
      },
    ]);
  });

  it("sums the chapters into one notice when more than five titles update", () => {
    const events = Array.from({ length: 6 }, (_, index) =>
      update(String(index), String(index), "reading", 2)
    );

    expect(mangaRefreshNotices(events, ["reading"], 3)).toEqual([
      {
        title: "Новые главы манги",
        message: "Новых глав в библиотеке: 12",
        eventKey: "manga:chapters:3:0",
      },
    ]);
  });
});
