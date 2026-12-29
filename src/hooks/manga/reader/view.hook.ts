import { useReaderActions } from "@/hooks/manga/reader/view/actions.hook";
import { useReaderConfig } from "@/hooks/manga/reader/view/config.hook";
import { useReaderControls } from "@/hooks/manga/reader/view/controls.hook";
import { useReaderTracking } from "@/hooks/manga/reader/view/tracking.hook";
import type { MangaReaderProps } from "@/types/ui/reader";

export function useReaderView({
  chapter,
  chapterKey,
  hit,
  initialPage,
  previousKeys,
  onPosition,
  navigationToken,
  onHistory,
  nextChapter,
  onClose,
  previous,
  next,
  onVisitPage,
}: MangaReaderProps) {
  const base = useReaderConfig({ chapter, initialPage });
  const tracking = useReaderTracking({
    base,
    chapter,
    chapterKey,
    hit,
    previousKeys,
    onPosition,
    navigationToken,
  });
  const controls = useReaderControls({
    base,
    tracking,
    chapter,
    next,
    onClose,
    onHistory,
    nextChapter,
  });
  const actions = useReaderActions({
    base,
    tracking,
    controls,
    previous,
    next,
    onClose,
    onPosition,
    onVisitPage,
  });

  return { ...base, ...tracking, ...controls, ...actions };
}
