import type { ReactNode } from "react";

import type { MangaChapter } from "@/api/manga.api";

export type NovelChromeProps = {
  title: string;
  chapter: MangaChapter;
  groups: MangaChapter[][];
  group: number;
  onPick: (chapter: MangaChapter) => void;
  onClose: () => void;
  onHistory: (delta: number) => void;
  onJumpPosition: (percent: number) => void;
  percent: number | null;
  ready: boolean;
  illustrated: boolean;
  actions: ReactNode;
  children: ReactNode;
};
