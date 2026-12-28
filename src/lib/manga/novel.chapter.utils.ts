import type { MangaChapter } from "@/api/manga.api";
import type { useI18n } from "@/hooks/i18n.hook";

export function novelChapterLabel(item: MangaChapter, t: ReturnType<typeof useI18n>["t"]) {
  return item.volume
    ? t("manga.novel.chapterLabel", { volume: item.volume, number: item.number })
    : t("manga.details.chapter", { number: item.number });
}
