import { queryOptions } from "@tanstack/react-query";
import { novelChapterKey, openNovelChapter } from "@/api/manga.api";
import type { MangaReaderInput, MangaServer } from "@/api/manga.api";
import { mangaSourceReadRetry } from "@/lib/manga/sourceRetry.utils";
import { settingsAtoms } from "@/store/settings.store";

export const manifestKey = (chapter: MangaReaderInput, server: MangaServer) =>
  [
    "manga",
    "manifest",
    chapter,
    chapter.source === "mangalib" ? settingsAtoms.mangaLibRequestDomain.get() : null,
    chapter.source === "mangalib" ? server : null,
  ] as const;
export const pageKey = (key: string, page: number) => ["manga", "page", key, page] as const;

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
