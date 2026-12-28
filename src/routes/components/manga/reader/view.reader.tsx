import type { QueryObserverResult } from "@tanstack/react-query";
import { useCell } from "@hullperse/hp_utils/react";
import { useReaderAutoScroll } from "@/hooks/manga/reader/auto.scroll.hook";
import {
  BOTTOM_BAR_REVEAL,
  TOP_BAR_REVEAL,
  useReaderBar,
} from "@/hooks/manga/reader/bottom.bar.hook";
import { useReaderScrollFade } from "@/hooks/manga/reader/scroll.fade.hook";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import { mangaSources, openMangaChapter } from "@/api/manga.api";
import type { MangaChapter, MangaHit, MangaReaderInput } from "@/api/manga.api";
import TitleBar from "@/components/shared/titlebar.component";
import { SelectPortalBoxCtx } from "@/components/ui/select.portal.context";
import { activeMangaServer, readerDisplays } from "@/config/manga/reader.config";
import type { readerModes } from "@/config/manga/reader.config";
import { MANGA_READER_HOTKEYS } from "@/config/settings/keybinds.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useOverlayDialog } from "@/hooks/overlay.hook";
import { useReaderHistControls } from "@/hooks/manga/reader/history.controls.hook";
import { useReaderZoomHotkeys } from "@/hooks/manga/reader/zoom.hook";
import { useReaderOverlays } from "@/hooks/manga/reader/overlays.hook";
import { useMangaPreload } from "@/hooks/manga/reader/preload.hook";
import { useReaderLayout } from "@/hooks/manga/reader/layout.hook";
import { ipcErrorCode } from "@/lib/core/system/ipc.error.utils";
import { manifestKey } from "@/lib/manga/reader.query.utils";
import { retryMangaRead } from "@/lib/manga/source.retry.utils";
import { shouldForwardWheel } from "@/lib/manga/reader.auto.utils";
import { readerColors, readerMode } from "@/lib/manga/reader.utils";
import { useReaderProgress } from "@/hooks/manga/reader/progress.hook";
import { settingsAtoms } from "@/store/settings.store";
import { mangaAutoRunning } from "@/store/manga.store";
import { ReaderAutoIndicator } from "@/routes/components/manga/reader/auto.indicator.reader";
import { ReaderToolbar } from "@/routes/components/manga/reader/toolbar.reader";
import { ReaderBottomBar } from "@/routes/components/manga/reader/bottom.bar.reader";
import { ReaderPreferences } from "@/routes/components/manga/reader/preferences.reader";
import { ReaderStage } from "@/routes/components/manga/reader/stage.reader";
import { AsuraMyAuthPrompt } from "@/routes/components/manga/sources/auth.prompt.sources";
import { ignoreReaderHotkey, runReaderHotkey } from "@/lib/manga/reader.hotkeys.utils";

const READER_NAV_HOTKEYS = MANGA_READER_HOTKEYS.filter(({ id }) => id !== "auto");

function closeReaderView({
  closeOverlay,
  settings,
  closePreferences,
  leave,
  onClose,
}: {
  closeOverlay: () => boolean;
  settings: boolean;
  closePreferences: () => void;
  leave: (action: () => void) => void;
  onClose: () => void;
}) {
  if (closeOverlay()) return;

  if (settings) closePreferences();
  else leave(onClose);
}

function MangaReader({
  chapter,
  title,
  hit,
  chapters,
  onJump,
  chapterKey,
  previousKeys,
  previous,
  next,
  nextChapter,
  onClose,
  initialPage,
  navigationToken,
  onPosition,
  onHistory,
  onVisitPage,
}: {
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
}) {
  const {
    t,
    mode,
    background,
    customBackground,
    brightness,
    autoMark,
    animated,
    readerGap,
    customTitleBarEnabled,
    page,
    settings,
    stripRestart,
    stripJump,
    stripStart,
    portalHost,
    attachReader,
    settingsButton,
    pagePicker,
    chaptersOpen,
    pageButton,
    chapterButton,
    openPagePicker,
    openChapterPicker,
    closeOverlay,
    bottomBar,
    data,
    error,
    strip,
    pair,
    spread,
    rtl,
    half,
    counter,
    inspectPage,
    readerProgress,
    pageLoaded,
    leave,
    closePreferences,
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
    handlePage,
    handleOffset,
    handleHold,
    handleRelease,
    handleLeave,
    handlePrevious,
    handleNext,
    handleToggleSettings,
    handleToggle,
    handleHoverStart,
    handleHoverEnd,
    handleJump,
  } = useLogicPart4({
    chapter,
    next,
    initialPage,
    chapterKey,
    hit,
    previousKeys,
    onPosition,
    navigationToken,
    onHistory,
    nextChapter,
    onClose,
    previous,
    onVisitPage,
  });

  return (
    <dialog
      ref={attachReader}
      tabIndex={-1}
      aria-label={t("manga.reader.title")}
      className="fixed inset-0 m-0 h-dvh max-h-none w-dvw max-w-none overflow-clip border-0 p-0 select-none backdrop:bg-black"
      style={readerColors(background, customBackground)}
      data-hotkeys-disabled
      data-vim-layer
      onCancel={(event) => {
        event.preventDefault();
        closeReaderView({ closeOverlay, settings, closePreferences, leave, onClose });
      }}
      onPointerMove={trackPointer}
      onFocus={handleReveal}
      onWheel={forwardWheel}
    >
      <SelectPortalBoxCtx.Provider value={portalHost}>
        <div className="flex h-full min-h-0 flex-col">
          {customTitleBarEnabled && <TitleBar title="iluhaAnime" />}
          <div className="relative min-h-0 flex-1">
            {authRequired ? (
              <AsuraMyAuthPrompt onRetry={handleRefetch} />
            ) : (
              <ReaderStage
                key={stripRestart}
                data={data}
                ready={readerProgress.ready}
                strip={strip}
                current={page}
                initialOffset={stripStart}
                jump={stripJump}
                gap={readerGap}
                mode={mode}
                pair={pair}
                spread={spread}
                half={half}
                inspect={inspectPage}
                step={step}
                failed={error !== null}
                onRetry={handleRetry}
                onPage={handlePage}
                onLoad={pageLoaded}
                onOffset={handleOffset}
              />
            )}
            <ReaderAutoIndicator running={auto.running} />
            <ReaderToolbar
              title={title}
              sourceName={sourceName}
              controls={controls}
              onHoverStart={handleHold}
              onHoverEnd={handleRelease}
              page={page}
              count={data?.count ?? 0}
              chapters={chapters}
              chapterKey={chapterKey}
              chaptersOpen={chaptersOpen}
              chapterButton={chapterButton}
              openChapterPicker={openChapterPicker}
              onJumpChapter={(target) => leave(() => onJump(target))}
              onBack={handleLeave}
              onPrevious={handlePrevious}
              onNext={handleNext}
              previousEnabled={previous !== undefined}
              nextEnabled={next !== undefined}
              settings={settings}
              settingsButton={settingsButton}
              onToggleSettings={handleToggleSettings}
              animated={animated}
            />
            {readerProgress.failed && (
              <p role="status" className="absolute top-14 right-2 bg-black p-1 text-xs text-white">
                {t("manga.reader.positionFailed")}
              </p>
            )}
            {settings && (
              <ReaderPreferences
                brightness={brightness}
                autoMark={autoMark}
                autoRunning={auto.running}
                onAutoToggle={handleToggle}
                onDisplayChange={displayChanged}
                onClose={closePreferences}
              />
            )}
            {data && (
              <ReaderBottomBar
                page={page}
                counter={counter}
                count={data.count}
                shown={bottomBar.shown}
                onHoverStart={handleHoverStart}
                onHoverEnd={handleHoverEnd}
                pagePicker={pagePicker}
                openPagePicker={openPagePicker}
                pageButton={pageButton}
                onJump={handleJump}
                paged={!strip}
                onStep={step}
                rtl={rtl}
              />
            )}
          </div>
        </div>
      </SelectPortalBoxCtx.Provider>
    </dialog>
  );
}

export default MangaReader;

function useLogicPart1({
  chapter,
  chapterKey,
  hit,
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
  previousKeys,
  setLoaded,
  onPosition,
  setSettings,
  setStripStart,
  strip,
  setStripJump,
  goToPage,
  initialPage,
  navigationToken,
}: {
  chapter: import("@/types/manga/api").MangaReaderInput;
  chapterKey: string;
  hit: {
    id: string;
    title: string;
    cover: string | null;
    status?: string | null | undefined;
    chapters?: number | null | undefined;
    suggestive: boolean;
    rating: string;
    aliases: string[];
    externalIds: { anilist: number | null; mal: number | null };
    webUrl?: string | null | undefined;
  };
  data: { key: string; count: number } | undefined;
  mode: "book" | "ltr" | "rtl" | "strip" | "vertical";
  handleResume: (next: number, _scrollOffset: number) => void;
  readerRef: React.RefObject<HTMLDialogElement | null>;
  scrollFade: boolean;
  modeRef: React.RefObject<"book" | "ltr" | "rtl" | "strip" | "vertical">;
  scrollTimer: React.RefObject<NodeJS.Timeout | null>;
  page: number;
  offset: React.RefObject<number>;
  end: boolean;
  loaded: boolean;
  autoMark: boolean;
  previousKeys: string[];
  setLoaded: React.Dispatch<React.SetStateAction<boolean>>;
  onPosition: ((page: number) => void) | undefined;
  setSettings: React.Dispatch<React.SetStateAction<boolean>>;
  setStripStart: React.Dispatch<React.SetStateAction<number>>;
  strip: boolean;
  setStripJump: React.Dispatch<React.SetStateAction<{ index: number; token: number }>>;
  goToPage: (index: number) => void;
  initialPage: number | undefined;
  navigationToken: number | undefined;
}) {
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

function useLogicPart2({
  chapter,
  initialPage,
  chapterKey,
  hit,
  previousKeys,
  onPosition,
  navigationToken,
  onHistory,
  nextChapter,
}: {
  chapter: import("@/types/manga/api").MangaReaderInput;
  initialPage: number | undefined;
  chapterKey: string;
  hit: {
    id: string;
    title: string;
    cover: string | null;
    status?: string | null | undefined;
    chapters?: number | null | undefined;
    suggestive: boolean;
    rating: string;
    aliases: string[];
    externalIds: { anilist: number | null; mal: number | null };
    webUrl?: string | null | undefined;
  };
  previousKeys: string[];
  onPosition: ((page: number) => void) | undefined;
  navigationToken: number | undefined;
  onHistory: ((delta: number) => void) | undefined;
  nextChapter: import("@/types/manga/api").MangaReaderInput | undefined;
}) {
  const { t } = useI18n();
  useOverlayDialog(true);
  const display = useCell(settingsAtoms.mangaReaderDisplay);
  const direction = useCell(settingsAtoms.mangaReaderDirection);
  const mode = readerMode(display, direction);
  const background = useCell(settingsAtoms.mangaReaderBackground);
  const customBackground = useCell(settingsAtoms.mangaReaderBackgroundCustom);
  const brightness = useCell(settingsAtoms.mangaBrightness);
  const autoMark = useCell(settingsAtoms.mangaAutoMarkRead);
  const panelsAlways = useCell(settingsAtoms.mangaBottomBarAlways);
  const scrollFade = useCell(settingsAtoms.scrollFade);
  const animated = useCell(settingsAtoms.mangaReaderAnimated);
  const readerGap = useCell(settingsAtoms.mangaReaderGap);
  const customTitleBarEnabled = useCell(settingsAtoms.customTitleBarEnabled);
  const [page, setPage] = useState<number>(0);
  const [settings, setSettings] = useState<boolean>(false);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [stripRestart, setStripRestart] = useState<number>(0);
  const [stripJump, setStripJump] = useState<{ index: number; token: number }>({
    index: 0,
    token: 0,
  });
  const offset = useRef<number>(0);
  const [stripStart, setStripStart] = useState<number>(0);
  const modeRef = useRef<(typeof readerModes)[number]>(mode);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readerRef = useRef<HTMLDialogElement>(null);
  const [portalHost, setPortalHost] = useState<HTMLDialogElement | null>(null);
  const attachReader = useCallback<(node: HTMLDialogElement | null) => void>(
    (node: HTMLDialogElement | null) => {
      readerRef.current = node;
      setPortalHost(node);
    },
    [],
  );
  const settingsButton = useRef<HTMLButtonElement>(null);
  const overlays = useReaderOverlays();
  const { pagePicker, chaptersOpen, overlay, pageButton, chapterButton } = overlays;
  const openPagePicker = (open: boolean) => overlays.openPagePicker(open);
  const openChapterPicker = (open: boolean) => overlays.openChapterPicker(open);
  const closeOverlay = () => overlays.closeOverlay();
  const bottomBar = useReaderBar({ always: panelsAlways, pinned: pagePicker });
  const topBar = useReaderBar({ always: panelsAlways, pinned: settings || overlay });
  const { data, error, refetch } = useQuery({
    queryKey: manifestKey(chapter, activeMangaServer),
    queryFn: () => openMangaChapter(chapter, activeMangaServer),
    staleTime: 60_000,
    retry: retryMangaRead,
    refetchOnWindowFocus: false,
  });
  const layout = useReaderLayout(mode, page, data?.count ?? 0, setPage);
  const { strip, pair, spread, rtl, half, end, counter } = layout;
  const inspectPage = (index: number, wide: boolean) => layout.inspectPage(index, wide);
  const turnPage = (delta: number) => layout.turnPage(delta);
  const goToPage = (index: number) => layout.goToPage(index);
  const handleResume = useCallback<(next: number, _scrollOffset: number) => void>(
    (next: number, _scrollOffset: number) => {
      const restored = 0;
      offset.current = restored;
      setStripStart(restored);
      setPage(initialPage ?? next);
    },
    [initialPage],
  );
  const { readerProgress, latest, pageLoaded, leave, closePreferences, jumpTo } = useLogicPart1({
    chapter,
    chapterKey,
    hit,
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
    previousKeys,
    setLoaded,
    onPosition,
    setSettings,
    setStripStart,
    strip,
    setStripJump,
    goToPage,
    initialPage,
    navigationToken,
  });
  useReaderHistControls(readerRef, settings || overlay, (delta) => {
    mangaAutoRunning.set(false);
    leave(() => onHistory?.(delta));
  });

  useMangaPreload(data, page, nextChapter);

  return {
    t,
    mode,
    background,
    customBackground,
    brightness,
    autoMark,
    animated,
    readerGap,
    customTitleBarEnabled,
    page,
    setPage,
    settings,
    setSettings,
    stripRestart,
    setStripRestart,
    stripJump,
    offset,
    stripStart,
    setStripStart,
    scrollTimer,
    readerRef,
    portalHost,
    attachReader,
    settingsButton,
    pagePicker,
    chaptersOpen,
    overlay,
    pageButton,
    chapterButton,
    openPagePicker,
    openChapterPicker,
    closeOverlay,
    bottomBar,
    topBar,
    data,
    error,
    refetch,
    strip,
    pair,
    spread,
    rtl,
    half,
    end,
    counter,
    inspectPage,
    turnPage,
    readerProgress,
    latest,
    pageLoaded,
    leave,
    closePreferences,
    jumpTo,
  };
}

function useLogicPart3({
  chapter,
  next,
  initialPage,
  chapterKey,
  hit,
  previousKeys,
  onPosition,
  navigationToken,
  onHistory,
  nextChapter,
  onClose,
}: {
  chapter: import("@/types/manga/api").MangaReaderInput;
  next: (() => void) | undefined;
  initialPage: number | undefined;
  chapterKey: string;
  hit: {
    id: string;
    title: string;
    cover: string | null;
    status?: string | null | undefined;
    chapters?: number | null | undefined;
    suggestive: boolean;
    rating: string;
    aliases: string[];
    externalIds: { anilist: number | null; mal: number | null };
    webUrl?: string | null | undefined;
  };
  previousKeys: string[];
  onPosition: ((page: number) => void) | undefined;
  navigationToken: number | undefined;
  onHistory: ((delta: number) => void) | undefined;
  nextChapter: import("@/types/manga/api").MangaReaderInput | undefined;
  onClose: () => void;
}) {
  const {
    t,
    mode,
    background,
    customBackground,
    brightness,
    autoMark,
    animated,
    readerGap,
    customTitleBarEnabled,
    page,
    setPage,
    settings,
    setSettings,
    stripRestart,
    setStripRestart,
    stripJump,
    offset,
    stripStart,
    setStripStart,
    scrollTimer,
    readerRef,
    portalHost,
    attachReader,
    settingsButton,
    pagePicker,
    chaptersOpen,
    overlay,
    pageButton,
    chapterButton,
    openPagePicker,
    openChapterPicker,
    closeOverlay,
    bottomBar,
    topBar,
    data,
    error,
    refetch,
    strip,
    pair,
    spread,
    rtl,
    half,
    end,
    counter,
    inspectPage,
    turnPage,
    readerProgress,
    latest,
    pageLoaded,
    leave,
    closePreferences,
    jumpTo,
  } = useLogicPart2({
    chapter,
    initialPage,
    chapterKey,
    hit,
    previousKeys,
    onPosition,
    navigationToken,
    onHistory,
    nextChapter,
  });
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

  function displayChanged(next: (typeof readerDisplays)[number]) {
    if (next === "strip") setStripStart(offset.current);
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

  const controls = topBar.shown || settings || overlay;
  const sourceName = mangaSources.find(({ id }) => id === chapter.source)?.name;
  const authRequired = chapter.source === "asurascansmy" && ipcErrorCode(error) === "AuthRequired";

  const handleReveal = useCallback<() => void>(() => topBar.reveal(), [topBar]);
  const handleRefetch = useCallback<
    () => Promise<QueryObserverResult<{ key: string; count: number }, Error>>
  >(() => refetch(), [refetch]);
  const handleRetry = useCallback<
    () => Promise<QueryObserverResult<{ key: string; count: number }, Error>>
  >(() => refetch(), [refetch]);

  return {
    t,
    mode,
    background,
    customBackground,
    brightness,
    autoMark,
    animated,
    readerGap,
    customTitleBarEnabled,
    page,
    setPage,
    settings,
    setSettings,
    stripRestart,
    stripJump,
    offset,
    stripStart,
    scrollTimer,
    portalHost,
    attachReader,
    settingsButton,
    pagePicker,
    chaptersOpen,
    pageButton,
    chapterButton,
    openPagePicker,
    openChapterPicker,
    closeOverlay,
    bottomBar,
    topBar,
    data,
    error,
    strip,
    pair,
    spread,
    rtl,
    half,
    counter,
    inspectPage,
    readerProgress,
    latest,
    pageLoaded,
    leave,
    closePreferences,
    jumpTo,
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

function useLogicPart4({
  chapter,
  next,
  initialPage,
  chapterKey,
  hit,
  previousKeys,
  onPosition,
  navigationToken,
  onHistory,
  nextChapter,
  onClose,
  previous,
  onVisitPage,
}: {
  chapter: import("@/types/manga/api").MangaReaderInput;
  next: (() => void) | undefined;
  initialPage: number | undefined;
  chapterKey: string;
  hit: {
    id: string;
    title: string;
    cover: string | null;
    status?: string | null | undefined;
    chapters?: number | null | undefined;
    suggestive: boolean;
    rating: string;
    aliases: string[];
    externalIds: { anilist: number | null; mal: number | null };
    webUrl?: string | null | undefined;
  };
  previousKeys: string[];
  onPosition: ((page: number) => void) | undefined;
  navigationToken: number | undefined;
  onHistory: ((delta: number) => void) | undefined;
  nextChapter: import("@/types/manga/api").MangaReaderInput | undefined;
  onClose: () => void;
  previous: (() => void) | undefined;
  onVisitPage: ((page: number) => void) | undefined;
}) {
  const {
    t,
    mode,
    background,
    customBackground,
    brightness,
    autoMark,
    animated,
    readerGap,
    customTitleBarEnabled,
    page,
    setPage,
    settings,
    setSettings,
    stripRestart,
    stripJump,
    offset,
    stripStart,
    scrollTimer,
    portalHost,
    attachReader,
    settingsButton,
    pagePicker,
    chaptersOpen,
    pageButton,
    chapterButton,
    openPagePicker,
    openChapterPicker,
    closeOverlay,
    bottomBar,
    topBar,
    data,
    error,
    strip,
    pair,
    spread,
    rtl,
    half,
    counter,
    inspectPage,
    readerProgress,
    latest,
    pageLoaded,
    leave,
    closePreferences,
    jumpTo,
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
  } = useLogicPart3({
    chapter,
    next,
    initialPage,
    chapterKey,
    hit,
    previousKeys,
    onPosition,
    navigationToken,
    onHistory,
    nextChapter,
    onClose,
  });
  const handlePage = useCallback<(next: number, position: number) => void>(
    (next, position) => {
      offset.current = position;
      setPage(next);

      if (scrollTimer.current) clearTimeout(scrollTimer.current);
      scrollTimer.current = setTimeout(() => latest.current.save(next, position), 1000);
    },
    [offset, setPage, scrollTimer, latest],
  );
  const handleOffset = useCallback<(position: number) => void>(
    (position) => {
      offset.current = position;
    },
    [offset],
  );
  const handleHold = useCallback<() => void>(() => topBar.hold(), [topBar]);
  const handleRelease = useCallback<() => void>(() => topBar.release(), [topBar]);
  const handleLeave = (): void => leave(onClose);
  const handlePrevious = (): void | undefined => previous && leave(previous);
  const handleNext = (): void | undefined => next && leave(next, true);
  const handleToggleSettings = (): void => {
    if (settings) closePreferences();
    else setSettings(true);
  };
  const handleToggle = useCallback<() => void>(() => auto.toggle(), [auto]);
  const handleHoverStart = useCallback<() => void>(() => bottomBar.hold(), [bottomBar]);
  const handleHoverEnd = useCallback<() => void>(() => bottomBar.release(), [bottomBar]);
  const handleJump = (index: number): void => {
    onPosition?.(page);

    if (onVisitPage) onVisitPage(index);
    else jumpTo(index);
  };

  return {
    t,
    mode,
    background,
    customBackground,
    brightness,
    autoMark,
    animated,
    readerGap,
    customTitleBarEnabled,
    page,
    settings,
    stripRestart,
    stripJump,
    stripStart,
    portalHost,
    attachReader,
    settingsButton,
    pagePicker,
    chaptersOpen,
    pageButton,
    chapterButton,
    openPagePicker,
    openChapterPicker,
    closeOverlay,
    bottomBar,
    data,
    error,
    strip,
    pair,
    spread,
    rtl,
    half,
    counter,
    inspectPage,
    readerProgress,
    pageLoaded,
    leave,
    closePreferences,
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
    handlePage,
    handleOffset,
    handleHold,
    handleRelease,
    handleLeave,
    handlePrevious,
    handleNext,
    handleToggleSettings,
    handleToggle,
    handleHoverStart,
    handleHoverEnd,
    handleJump,
  };
}
