import type { PointerEvent as ReactPointerEvent, SyntheticEvent } from "react";
import { useCell } from "@hullperse/hp_utils/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { MangaChapter } from "@/api/manga.api";
import TitleBar from "@/components/shared/titlebar.component";
import { SelectPortalBoxCtx } from "@/components/ui/select.portal.context";
import { MANGA_READER_HOTKEYS } from "@/config/settings/keybinds.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { isTextEntryTarget } from "@/lib/core/hotkeys/filter.hotkeys.utils";
import { useI18n } from "@/hooks/i18n.hook";
import {
  BOTTOM_BAR_REVEAL,
  TOP_BAR_REVEAL,
  useReaderBar,
} from "@/hooks/manga/reader/bottom.bar.hook";
import { useReaderAutoScroll } from "@/hooks/manga/reader/auto.scroll.hook";
import { useReaderHistControls } from "@/hooks/manga/reader/history.controls.hook";
import { useReaderScrollFade } from "@/hooks/manga/reader/scroll.fade.hook";
import { useReaderZoomHotkeys } from "@/hooks/manga/reader/zoom.hook";
import { useReaderOverlays } from "@/hooks/manga/reader/overlays.hook";
import { useOverlayDialog } from "@/hooks/overlay.hook";
import { ReaderAutoIndicator } from "@/routes/components/manga/reader/auto.indicator.reader";
import { PageIndicator } from "@/routes/components/manga/reader/page.indicator.reader";
import { ReaderToolbar } from "@/routes/components/manga/reader/toolbar.reader";
import { settingsAtoms } from "@/store/settings.store";
import NovelPreferences from "@/routes/components/manga/novel/preferences.novel";
import { novelChapterLabel } from "@/lib/manga/novel.chapter.utils";
import { novelSurround } from "@/lib/manga/novel.appearance.utils";
import { Translations } from "@/routes/components/manga/novel/translations.novel";

const NOVEL_READER_KEYS = MANGA_READER_HOTKEYS.filter(
  ({ id }) => id === "up" || id === "down" || id === "close",
);

function NovelChrome({
  title,
  chapter,
  groups,
  group,
  onPick,
  onClose,
  onHistory,
  onJumpPosition,
  percent,
  ready,
  illustrated,
  actions,
  children,
}: {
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
}) {
  const {
    t,
    titleBar,
    appearance,
    animated,
    dialog,
    attachDialog,
    settings,
    target,
    setTarget,
    settingsButton,
    chaptersOpen,
    chapterButton,
    pagePicker,
    pageButton,
    openChapterPicker,
    openPagePicker,
    bar,
    bottom,
    chapters,
    auto,
    leave,
    go,
    closeSettings,
    versions,
    previous,
    next,
    handleCancel,
    handlePointerMove,
    handleReveal,
    handleHold,
    handleRelease,
    handleSetTarget,
    handleGo,
    handleNext,
    handleToggleSettings,
    handlePointerEnter,
    handlePointerLeave,
    handleJumpPosition,
    handleAutoToggle,
  } = useLogicPart2({ groups, group, chapter, ready, onPick, onHistory, onClose, onJumpPosition });

  return (
    <dialog
      ref={attachDialog}
      tabIndex={-1}
      aria-label={t("manga.novel.readerTitle")}
      className="fixed inset-0 m-0 h-dvh max-h-none w-dvw max-w-none overflow-clip border-0 p-0 backdrop:bg-black"
      style={novelSurround(appearance)}
      data-hotkeys-disabled
      data-vim-layer
      onCancel={handleCancel}
      onPointerMove={handlePointerMove}
      onFocus={handleReveal}
    >
      <SelectPortalBoxCtx.Provider value={dialog}>
        <div className="flex h-full min-h-0 flex-col">
          {titleBar && <TitleBar title="iluhaAnime" />}
          <div className="relative flex min-h-0 flex-1 flex-col">
            {children}
            <ReaderToolbar
              title={title}
              sourceName="RanobeLib"
              controls={bar.shown}
              onHoverStart={handleHold}
              onHoverEnd={handleRelease}
              page={0}
              count={0}
              progressPercent={percent ?? undefined}
              chapters={chapters}
              chapterLabel={(chapter) => novelChapterLabel(chapter, t)}
              chapterActions={
                versions.length > 1 || target !== null ? (
                  <Translations
                    versions={versions}
                    active={chapter.id}
                    open={target !== null}
                    onToggle={handleSetTarget}
                    onPick={(value) => {
                      setTarget(null);

                      if (value.id !== chapter.id) onPick(value);
                    }}
                  />
                ) : null
              }
              chapterKey={chapter.key}
              chaptersOpen={chaptersOpen}
              chapterButton={chapterButton}
              openChapterPicker={openChapterPicker}
              onJumpChapter={(row) => go(groups.findIndex((rows) => rows[0]?.key === row.key))}
              onBack={leave}
              onPrevious={handleGo}
              onNext={handleNext}
              previousEnabled={previous}
              nextEnabled={next}
              settings={settings}
              settingsButton={settingsButton}
              onToggleSettings={handleToggleSettings}
              animated={animated}
            />
            <ReaderAutoIndicator running={auto.running} />
            {percent !== null && (
              <div
                data-no-wheel
                className="pointer-events-none absolute inset-x-0 bottom-2 z-(--z-panel) flex justify-center"
              >
                <div
                  inert={!bottom.shown}
                  aria-hidden={!bottom.shown}
                  onPointerEnter={handlePointerEnter}
                  onPointerLeave={handlePointerLeave}
                  className={bottom.shown ? "opacity-100" : "opacity-0"}
                >
                  <PageIndicator
                    percentMode
                    page={Math.round(percent / 5)}
                    count={21}
                    counter={`${percent}%`}
                    open={pagePicker}
                    onOpenChange={openPagePicker}
                    trigger={pageButton}
                    onJump={handleJumpPosition}
                  />
                </div>
              </div>
            )}
            {settings && (
              <NovelPreferences
                actions={actions}
                autoRunning={auto.running}
                illustrated={illustrated}
                onClose={closeSettings}
                onAutoToggle={handleAutoToggle}
              />
            )}
          </div>
        </div>
      </SelectPortalBoxCtx.Provider>
    </dialog>
  );
}

export default NovelChrome;

function useLogicPart1({
  groups,
  group,
  chapter,
  ready,
  onPick,
  onHistory,
  onClose,
}: {
  groups: {
    id: string;
    number: string;
    volume: string | null;
    key: string;
    title: string | null;
    language: "en" | "ru";
    group: string | null;
    locked: boolean;
    lockReason: "closed" | "external" | "paid" | null;
    availableAt: string | null;
    branch: number | null;
  }[][];
  group: number;
  chapter: {
    id: string;
    number: string;
    volume: string | null;
    key: string;
    title: string | null;
    language: "en" | "ru";
    group: string | null;
    locked: boolean;
    lockReason: "closed" | "external" | "paid" | null;
    availableAt: string | null;
    branch: number | null;
  };
  ready: boolean;
  onPick: (chapter: {
    id: string;
    number: string;
    volume: string | null;
    key: string;
    title: string | null;
    language: "en" | "ru";
    group: string | null;
    locked: boolean;
    lockReason: "closed" | "external" | "paid" | null;
    availableAt: string | null;
    branch: number | null;
  }) => void;
  onHistory: (delta: number) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  useOverlayDialog(true);
  const titleBar = useCell(settingsAtoms.customTitleBarEnabled);
  const appearance = useCell(settingsAtoms.novelReader);
  const animated = useCell(settingsAtoms.mangaReaderAnimated);
  const always = useCell(settingsAtoms.mangaBottomBarAlways);
  const scrollFade = useCell(settingsAtoms.scrollFade);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const attachDialog = useCallback<(element: HTMLDialogElement | null) => void>(
    (element: HTMLDialogElement | null) => {
      dialogRef.current = element;
      setDialog(element);
    },
    [],
  );
  const [settings, setSettings] = useState<boolean>(false);
  const [target, setTarget] = useState<number | null>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const overlays = useReaderOverlays();
  const { chaptersOpen, chapterButton, pagePicker, pageButton } = overlays;
  const openChapterPicker = (open: boolean) => overlays.openChapterPicker(open);
  const openPagePicker = (open: boolean) => overlays.openPagePicker(open);
  const closeOverlay = () => overlays.closeOverlay();
  const blocked = settings || chaptersOpen || pagePicker || target !== null;
  const bar = useReaderBar({ always, pinned: blocked });
  const bottom = useReaderBar({ always, pinned: pagePicker });
  const chapters = useMemo<MangaChapter[]>(
    () =>
      groups.flatMap((rows) => {
        const row = rows.find((item) => !item.locked);

        return row ? [row] : [];
      }),
    [groups],
  );

  useEffect(() => {
    if (!dialog) return;

    if (!dialog.open) dialog.showModal();
    const frame = requestAnimationFrame(() => dialog.focus());

    return () => cancelAnimationFrame(frame);
  }, [dialog]);

  const nextVersion = groups[group - 1]?.find(
    (row) => row.branch === chapter.branch && !row.locked,
  );
  const auto = useReaderAutoScroll(dialogRef, {
    ready,
    text: true,
    end: true,
    blocked,
    next: nextVersion ? () => onPick(nextVersion) : undefined,
  });

  useReaderZoomHotkeys(dialogRef, true);
  useReaderScrollFade(dialogRef, { enabled: scrollFade, ready });
  useReaderHistControls(dialogRef, blocked, (delta) => {
    auto.stop();
    onHistory(delta);
  });

  function leave() {
    auto.stop();
    onClose();
  }

  function go(index: number) {
    auto.stop();
    const versions = groups[index]?.filter((row) => !row.locked) ?? [];
    const sameBranch = versions.find((row) => row.branch === chapter.branch);

    if (sameBranch) onPick(sameBranch);
    else if (versions.length) setTarget(index);
  }

  return {
    t,
    titleBar,
    appearance,
    animated,
    dialogRef,
    dialog,
    attachDialog,
    settings,
    setSettings,
    target,
    setTarget,
    settingsButton,
    chaptersOpen,
    chapterButton,
    pagePicker,
    pageButton,
    openChapterPicker,
    openPagePicker,
    closeOverlay,
    blocked,
    bar,
    bottom,
    chapters,
    auto,
    leave,
    go,
  };
}

function useLogicPart2({
  groups,
  group,
  chapter,
  ready,
  onPick,
  onHistory,
  onClose,
  onJumpPosition,
}: {
  groups: {
    id: string;
    number: string;
    volume: string | null;
    key: string;
    title: string | null;
    language: "en" | "ru";
    group: string | null;
    locked: boolean;
    lockReason: "closed" | "external" | "paid" | null;
    availableAt: string | null;
    branch: number | null;
  }[][];
  group: number;
  chapter: {
    id: string;
    number: string;
    volume: string | null;
    key: string;
    title: string | null;
    language: "en" | "ru";
    group: string | null;
    locked: boolean;
    lockReason: "closed" | "external" | "paid" | null;
    availableAt: string | null;
    branch: number | null;
  };
  ready: boolean;
  onPick: (chapter: {
    id: string;
    number: string;
    volume: string | null;
    key: string;
    title: string | null;
    language: "en" | "ru";
    group: string | null;
    locked: boolean;
    lockReason: "closed" | "external" | "paid" | null;
    availableAt: string | null;
    branch: number | null;
  }) => void;
  onHistory: (delta: number) => void;
  onClose: () => void;
  onJumpPosition: (percent: number) => void;
}) {
  const {
    t,
    titleBar,
    appearance,
    animated,
    dialogRef,
    dialog,
    attachDialog,
    settings,
    setSettings,
    target,
    setTarget,
    settingsButton,
    chaptersOpen,
    chapterButton,
    pagePicker,
    pageButton,
    openChapterPicker,
    openPagePicker,
    closeOverlay,
    blocked,
    bar,
    bottom,
    chapters,
    auto,
    leave,
    go,
  } = useLogicPart1({ groups, group, chapter, ready, onPick, onHistory, onClose });

  function closeSettings() {
    setSettings(false);
    settingsButton.current?.focus();
  }

  function closeLayer() {
    if (closeOverlay()) return;

    if (target !== null) setTarget(null);
    else if (settings) closeSettings();
    else leave();
  }

  function selectOpen() {
    return !!dialogRef.current?.querySelector('[role="combobox"][aria-expanded="true"]');
  }

  useResolvedHotkeys(NOVEL_READER_KEYS, {
    target: dialogRef,
    capture: true,
    ignore: (event) =>
      selectOpen() || (event.code !== "Escape" && (blocked || isTextEntryTarget(event.target))),
    onAction: (action, event) => {
      event.stopPropagation();

      if (action === "close") {
        closeLayer();

        return;
      }

      const scroller = dialogRef.current?.querySelector<HTMLElement>("[data-reader-scroll]");
      scroller?.scrollBy(0, (action === "up" ? -1 : 1) * scroller.clientHeight * 0.8);
    },
  });

  const versions = groups[target ?? group] ?? [];
  const previous = groups[group + 1]?.some((row) => !row.locked) ?? false;
  const next = groups[group - 1]?.some((row) => !row.locked) ?? false;

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement, Event>): void => {
    event.preventDefault();

    if (!selectOpen()) closeLayer();
  };
  const handlePointerMove = useCallback<(event: ReactPointerEvent<HTMLDialogElement>) => void>(
    (event) => {
      if (event.clientY <= TOP_BAR_REVEAL) bar.reveal();

      if (event.clientY >= window.innerHeight - BOTTOM_BAR_REVEAL) bottom.reveal();
    },
    [bar, bottom],
  );
  const handleReveal = useCallback<() => void>(() => bar.reveal(), [bar]);
  const handleHold = useCallback<() => void>(() => bar.hold(), [bar]);
  const handleRelease = useCallback<() => void>(() => bar.release(), [bar]);
  const handleSetTarget = useCallback<() => void>(
    () => setTarget(target === null ? group : null),
    [setTarget, target, group],
  );
  const handleGo = (): void => go(group + 1);
  const handleNext = (): void => go(group - 1);
  const handleToggleSettings = (): void => {
    if (settings) closeSettings();
    else setSettings(true);
  };
  const handlePointerEnter = useCallback<() => void>(() => bottom.hold(), [bottom]);
  const handlePointerLeave = useCallback<() => void>(() => bottom.release(), [bottom]);
  const handleJumpPosition = useCallback<(index: number) => void>(
    (index) => onJumpPosition(index * 5),
    [onJumpPosition],
  );
  const handleAutoToggle = (): void => {
    closeSettings();
    auto.toggle();
  };

  return {
    t,
    titleBar,
    appearance,
    animated,
    dialog,
    attachDialog,
    settings,
    target,
    setTarget,
    settingsButton,
    chaptersOpen,
    chapterButton,
    pagePicker,
    pageButton,
    openChapterPicker,
    openPagePicker,
    bar,
    bottom,
    chapters,
    auto,
    leave,
    go,
    closeSettings,
    versions,
    previous,
    next,
    handleCancel,
    handlePointerMove,
    handleReveal,
    handleHold,
    handleRelease,
    handleSetTarget,
    handleGo,
    handleNext,
    handleToggleSettings,
    handlePointerEnter,
    handlePointerLeave,
    handleJumpPosition,
    handleAutoToggle,
  };
}
