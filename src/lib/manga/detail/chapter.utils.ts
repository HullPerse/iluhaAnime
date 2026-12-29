import type { MangaChapter, MangaSource } from "@/api/manga.api";

export function resumeChapter(
  rows: MangaChapter[],
  source: MangaSource,
  chapterId?: string,
  chapterKey?: string,
) {
  const exact = rows.find((row) => row.id === chapterId && !row.locked);

  return source === "ranobelib"
    ? exact
    : (exact ?? rows.find((row) => row.key === chapterKey && !row.locked));
}
