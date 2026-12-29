import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import { useCallback } from "react";

import { mangaSources } from "@/api/manga.api";
import type { MangaReaderInput } from "@/api/manga.api";
import type { readerDisplays } from "@/config/manga/reader.config";
import { MANGA_READER_HOTKEYS } from "@/config/settings/keybinds.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useReaderAutoScroll } from "@/hooks/manga/reader/auto/scroll.hook";
import { BOTTOM_BAR_REVEAL, TOP_BAR_REVEAL } from "@/hooks/manga/reader/bottom.bar.hook";
import { useReaderHistControls } from "@/hooks/manga/reader/history.controls.hook";
import { useMangaPreload } from "@/hooks/manga/reader/preload.hook";
import type { useReaderConfig } from "@/hooks/manga/reader/view/config.hook";
import type { useReaderTracking } from "@/hooks/manga/reader/view/tracking.hook";
import { useReaderZoomHotkeys } from "@/hooks/manga/reader/zoom.hook";
import { ipcErrorCode } from "@/lib/core/system/ipc.error.utils";
import { closeReaderView } from "@/lib/manga/reader/close.utils";
import { shouldForwardWheel } from "@/lib/manga/reader.auto.utils";
import { ignoreReaderHotkey, runReaderHotkey } from "@/lib/manga/reader.hotkeys.utils";
import { mangaAutoRunning } from "@/store/manga.store";

const READER_NAV_HOTKEYS = MANGA_READER_HOTKEYS.filter(({ id }) => id !== "auto");

export function useReaderControls({
  base,
  tracking,
  chapter,
  next,
  onClose,
  onHistory,
  nextChapter,
}: {
  base: ReturnType<typeof useReaderConfig>;
  tracking: ReturnType<typeof useReaderTracking>;
  chapter: MangaReaderInput;
  next: (() => void) | undefined;
  onClose: () => void;
  onHistory: ((delta: number) => void) | undefined;
  nextChapter: MangaReaderInput | undefined;
}) {
  const {
    mode,
    settings,
    setStripRestart,
    offset,
    setStripStart,
    readerRef,
    overlay,
    closeOverlay,
    bottomBar,
    topBar,
    data,
    error,
    refetch,
    strip,
    rtl,
    end,
    page,
    turnPage,
  } = base;
  const { readerProgress, leave, closePreferences } = tracking;
  const auto = useReaderAutoScroll(readerRef, {
    blocked: overlay,
    ready: readerProgress.ready,
    end,
    step: () => step(1),
    next: next ? () => leave(next, true) : undefined,
  });

  function trackPointer(event: ReactPointerEvent<HTMLDialogElement>) {
    if (event.clientY <= TOP_BAR_REVEAL) topBar.reveal();

    if (event.clientY >= window.innerHeight - BOTTOM_BAR_REVEAL) bottomBar.reveal();
  }

  function step(delta: number) {
    offset.current = 0;
    setStripStart(0);
    turnPage(delta);
  }

  function displayChanged(nextDisplay: (typeof readerDisplays)[number]) {
    if (nextDisplay === "strip") setStripStart(offset.current);
    else {
      offset.current = 0;
      setStripStart(0);
    }

    setStripRestart((value) => value + 1);
  }

  function forwardWheel(event: ReactWheelEvent<HTMLDialogElement>) {
    if (event.ctrlKey || event.altKey) return;
    const { target } = event;

    if (!(target instanceof Element) || !shouldForwardWheel(target)) return;
    const scroller = readerRef.current?.querySelector<HTMLElement>("[data-reader-scroll]");

    if (!scroller || scroller.contains(target)) return;
    let unit = 1;

    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) unit = 16;
    else if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) unit = scroller.clientHeight;
    scroller.scrollBy({ top: event.deltaY * unit, left: event.deltaX * unit });
  }

  useReaderZoomHotkeys(readerRef);

  useResolvedHotkeys(READER_NAV_HOTKEYS, {
    target: readerRef,
    capture: true,
    ignore: (event) => ignoreReaderHotkey(event, overlay, settings),
    onAction: (action, event) => {
      event.stopPropagation();

      if (action === "close") {
        closeReaderView({ closeOverlay, settings, closePreferences, leave, onClose });

        return;
      }

      if (settings || overlay) return;
      runReaderHotkey(action, {
        strip,
        mode,
        rtl,
        viewport: readerRef.current?.querySelector<HTMLElement>("[data-manga-strip]"),
        step,
      });
    },
  });

  useReaderHistControls(readerRef, settings || overlay, (delta) => {
    mangaAutoRunning.set(false);
    leave(() => onHistory?.(delta));
  });

  useMangaPreload(data, page, nextChapter);

  const controls = topBar.shown || settings || overlay;
  const sourceName = mangaSources.find(({ id }) => id === chapter.source)?.name;
  const authRequired = chapter.source === "asurascansmy" && ipcErrorCode(error) === "AuthRequired";

  const handleReveal = useCallback<() => void>(() => topBar.reveal(), [topBar]);
  const handleRefetch = useCallback(() => refetch(), [refetch]);
  const handleRetry = useCallback(() => refetch(), [refetch]);

  return {
    auto,
    trackPointer,
    step,
    displayChanged,
    forwardWheel,
    controls,
    sourceName,
    authRequired,
    handleReveal,
    handleRefetch,
    handleRetry,
  };
}
