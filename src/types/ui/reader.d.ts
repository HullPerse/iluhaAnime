import type { MangaChapter, MangaHit, MangaReaderInput } from "@/api/manga.api";

export interface MangaReaderProps {
  chapter: MangaReaderInput;
  title: string;
  hit: MangaHit;
  chapters: MangaChapter[];
  onJump: (chapter: MangaChapter) => void;
  chapterKey: string;
  previousKeys: string[];
  previous: (() => void) | undefined;
  next: (() => void) | undefined;
  nextChapter: MangaReaderInput | undefined;
  onClose: () => void;
  initialPage?: number;
  navigationToken?: number;
  onPosition?: (page: number) => void;
  onHistory?: (delta: number) => void;
  onVisitPage?: (page: number) => void;
}
