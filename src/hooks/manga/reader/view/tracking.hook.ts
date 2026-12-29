import { useEffect, useEffectEvent, useRef } from "react";

import type { MangaHit, MangaReaderInput } from "@/api/manga.api";
import { useReaderProgress } from "@/hooks/manga/reader/progress.hook";
import { useReaderScrollFade } from "@/hooks/manga/reader/scroll.fade.hook";
import type { useReaderConfig } from "@/hooks/manga/reader/view/config.hook";

export function useReaderTracking({
  base,
  chapter,
  chapterKey,
  hit,
  previousKeys,
  onPosition,
  navigationToken,
}: {
  base: ReturnType<typeof useReaderConfig>;
  chapter: MangaReaderInput;
  chapterKey: string;
  hit: MangaHit;
  previousKeys: string[];
  onPosition: ((page: number) => void) | undefined;
  navigationToken: number | undefined;
}) {
  const {
    data,
    mode,
    handleResume,
    readerRef,
    scrollFade,
    modeRef,
    scrollTimer,
    page,
    offset,
    end,
    loaded,
    autoMark,
    setLoaded,
    setSettings,
    setStripStart,
    strip,
    setStripJump,
    goToPage,
    initialPage,
  } = base;
  const readerProgress = useReaderProgress({
    chapter,
    chapterKey,
    hit,
    count: data?.count ?? 0,
    mode,
    onResume: handleResume,
  });
  useReaderScrollFade(readerRef, {
    enabled: scrollFade,
    ready: readerProgress.ready,
  });
  const latest = useRef<ReturnType<typeof useReaderProgress>>(readerProgress);

  useEffect(() => {
    const dialog = readerRef.current;

    if (dialog && !dialog.open) dialog.showModal();
    const frame = requestAnimationFrame(() => dialog?.focus());

    return () => cancelAnimationFrame(frame);
  }, [readerRef]);

  useEffect(() => {
    latest.current = readerProgress;
  }, [readerProgress]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode, modeRef]);

  useEffect(
    () => () => {
      if (scrollTimer.current) clearTimeout(scrollTimer.current);
    },
    [scrollTimer],
  );

  useEffect(() => {
    if (!readerProgress.ready) return;
    const timer = setTimeout(() => latest.current.save(page, offset.current), 1000);

    return () => clearTimeout(timer);
  }, [page, readerProgress.ready, offset]);

  useEffect(() => {
    const condition = !end || !loaded || !autoMark || !readerProgress.ready;

    if (condition) return;
    const timer = setTimeout(() => latest.current.save(page, offset.current, previousKeys), 1500);

    return () => clearTimeout(timer);
  }, [autoMark, end, loaded, page, previousKeys, readerProgress.ready, offset]);

  function pageLoaded(index: number) {
    if (data && index === data.count - 1) setLoaded(true);
  }

  function leave(action: () => void, complete = false) {
    onPosition?.(page);
    readerProgress.save(page, offset.current, complete && autoMark && loaded ? previousKeys : []);
    action();
  }

  function closePreferences() {
    setSettings(false);
    readerRef.current?.focus();
  }

  function jumpTo(index: number) {
    offset.current = 0;
    setStripStart(0);

    if (strip) setStripJump((current) => ({ index, token: current.token + 1 }));
    goToPage(index);
  }

  const restoreNavigation = useEffectEvent<() => void>(() => {
    if (initialPage !== undefined) jumpTo(initialPage);
  });
  const restoredNavigation = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!readerProgress.ready || restoredNavigation.current === navigationToken) return;
    restoredNavigation.current = navigationToken;
    restoreNavigation();
  }, [navigationToken, readerProgress.ready]);

  return { readerProgress, latest, pageLoaded, leave, closePreferences, jumpTo };
}
