import { queryOptions } from "@tanstack/react-query";
import { novelChapterKey, openNovelChapter } from "@/api/manga.api";
import type { MangaReaderInput, MangaServer } from "@/api/manga.api";
import { mangaSourceReadRetry } from "@/lib/manga/source.retry.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { MangaLibDomain } from "@/types/ui/settings";

export const manifestKey = (
  chapter: MangaReaderInput,
  server: MangaServer,
): readonly ["manga", "manifest", MangaReaderInput, MangaLibDomain | null, MangaServer | null] => [
  "manga",
  "manifest",
  chapter,
  chapter.source === "mangalib" ? settingsAtoms.mangaLibRequestDomain.get() : null,
  chapter.source === "mangalib" ? server : null,
];
export const pageKey = (key: string, page: number): readonly ["manga", "page", string, number] => [
  "manga",
  "page",
  key,
  page,
];

export function novelChapterQuery(chapter: MangaReaderInput, nsfw: boolean) {
  return queryOptions({
    queryKey: novelChapterKey(chapter, nsfw),
    queryFn: () => openNovelChapter(chapter, nsfw),
    retry: mangaSourceReadRetry(chapter.source),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}
