import { useReaderNavigation } from "@/hooks/manga/reader/navigation.hook";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MangaChapter, MangaPersonRole, MangaSource } from "@/api/manga.api";
import { useMangaDetailData } from "@/hooks/manga/detail.hook";
import { useReadingPresence } from "@/hooks/manga/reader/presence.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { groupChapters, translationId } from "@/lib/manga/reader.chapter.utils";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import { searchLocalManga } from "@/store/manga.store";
import { resumeChapter } from "@/lib/manga/detail/chapter.utils";

export function useMangaDetailView({
  source,
  id,
  nsfw,
  chapterKey,
  chapterId,
  onClose,
}: {
  source: MangaSource;
  id: string;
  nsfw: boolean;
  chapterKey: string | undefined;
  chapterId: string | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const navigation = useReaderNavigation();
  const chapter = navigation.chapter;
  const setChapter = navigation.visit;
  const [missingChapter, setMissingChapter] = useState<boolean>(false);
  const visitedHistory = useRef<boolean>(false);
  const { data, error, isPending, refetch, refresh } = useMangaDetailData(source, id, nsfw);
  const groups = useMemo<MangaChapter[][]>(() => groupChapters(data?.chapters ?? []), [data]);
  const reading = chapter !== null && data !== undefined;
  useReadingPresence(data?.title.title, chapter?.number);
  useEffect(() => {
    const condition = (!chapterKey && !chapterId) || !data || visitedHistory.current;

    if (condition) return;
    visitedHistory.current = true;
    const row = resumeChapter(data.chapters, source, chapterId, chapterKey);

    if (row) setChapter(row);
    else setMissingChapter(true);
  }, [chapterId, chapterKey, data, setChapter, source]);
  const pickChapter = (row: MangaChapter) => {
    if (source === "ranobelib") {
      const key = `${source}:${id}`;
      const previous = settingsAtoms.mangaTranslation.get();
      const value = translationId(row, true);

      if (previous[key] !== value) {
        patchSettings({ mangaTranslation: { ...previous, [key]: value } });
      }
    }

    setChapter(row);
  };

  const searchFor = (query: string, role?: MangaPersonRole, key?: string) => {
    const value = query.trim();

    if (!value) return;
    onClose();
    searchLocalManga(
      value,
      role ? { name: value, role, ...(key ? { key } : {}), source } : undefined,
    );
  };

  const handlePositionAnchor = useCallback<
    (anchor: {
      block: number;
      fingerprint: string;
      offset: number;
      ratio: number;
      at: number;
    }) => void
  >((anchor) => navigation.positionAnchor(anchor), [navigation]);
  const handleVisit = useCallback<
    (anchor: {
      block: number;
      fingerprint: string;
      offset: number;
      ratio: number;
      at: number;
    }) => void
  >((anchor) => navigation.visit(chapter, undefined, anchor), [navigation, chapter]);
  const handleMove = useCallback<(delta: number) => void>(
    (delta) => navigation.move(delta),
    [navigation],
  );
  const handleSetChapter = useCallback<() => void>(() => setChapter(null), [setChapter]);
  const handlePosition = useCallback<(page: number) => void>(
    (page) => navigation.position(page),
    [navigation],
  );
  const handleHistory = useCallback<(delta: number) => void>(
    (delta) => navigation.move(delta),
    [navigation],
  );
  const handleVisitPage = useCallback<(page: number) => void>(
    (page) => navigation.visit(chapter, page),
    [navigation, chapter],
  );
  const handleClose = useCallback<() => void>(() => setChapter(null), [setChapter]);

  return {
    t,
    navigation,
    chapter,
    setChapter,
    missingChapter,
    data,
    error,
    isPending,
    refetch,
    refresh,
    groups,
    reading,
    pickChapter,
    searchFor,
    handlePositionAnchor,
    handleVisit,
    handleMove,
    handleSetChapter,
    handlePosition,
    handleHistory,
    handleVisitPage,
    handleClose,
  };
}
