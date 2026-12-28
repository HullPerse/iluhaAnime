import type { MangaChapter } from "@/api/manga.api";
import type { NovelPosition } from "@/types/manga/novel";

export type Location = { chapter: MangaChapter; page?: number; anchor?: NovelPosition };
