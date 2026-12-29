import { useCallback, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCell } from "@hullperse/hp_utils/react";

import { openMangaChapter } from "@/api/manga.api";
import type { MangaReaderInput } from "@/api/manga.api";
import { activeMangaServer } from "@/config/manga/reader.config";
import type { readerModes } from "@/config/manga/reader.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useReaderBar } from "@/hooks/manga/reader/bottom.bar.hook";
import { useReaderLayout } from "@/hooks/manga/reader/layout.hook";
import { useReaderOverlays } from "@/hooks/manga/reader/overlays.hook";
import { useOverlayDialog } from "@/hooks/overlay.hook";
import { manifestKey } from "@/lib/manga/reader.query.utils";
import { readerMode } from "@/lib/manga/reader.utils";
import { retryMangaRead } from "@/lib/manga/source.retry.utils";
import { settingsAtoms } from "@/store/settings.store";

export function useReaderConfig({
  chapter,
  initialPage,
}: {
  chapter: MangaReaderInput;
  initialPage: number | undefined;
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
    loaded,
    setLoaded,
    stripRestart,
    setStripRestart,
    stripJump,
    setStripJump,
    offset,
    stripStart,
    setStripStart,
    modeRef,
    scrollFade,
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
    goToPage,
    handleResume,
    initialPage,
  };
}
