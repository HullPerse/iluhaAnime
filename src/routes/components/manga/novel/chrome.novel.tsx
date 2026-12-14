import { useCell } from "@hullperse/hp_utils/react";
import { Languages } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { MangaChapter } from "@/api/manga.api";
import TitleBar from "@/components/shared/titlebar.component";
import { Button } from "@/components/ui/button.component";
import { SelectPortalContainerContext } from "@/components/ui/select.component";
import { MANGA_READER_HOTKEYS } from "@/config/settings/keybinds.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { isTextEntryTarget } from "@/lib/core/hotkeys/filterHotkeys.utils";
import { useI18n } from "@/hooks/i18n.hook";
import {
  READER_BOTTOM_BAR_REVEAL_ZONE,
  READER_TOP_BAR_REVEAL_ZONE,
  useReaderBar,
} from "@/hooks/manga/reader/bottomBar.hook";
import { useReaderAutoScroll } from "@/hooks/manga/reader/autoScroll.hook";
import { useDismissOnOutside } from "@/hooks/manga/reader/dismiss.hook";
import { useReaderHistoryControls } from "@/hooks/manga/reader/historyControls.hook";
import { useReaderScrollFade } from "@/hooks/manga/reader/scrollFade.hook";
import { useReaderZoomShortcuts } from "@/hooks/manga/reader/zoom.hook";
import { useReaderOverlays } from "@/hooks/manga/reader/overlays.hook";
import { useOverlayDialog } from "@/hooks/overlay.hook";
import { readerButton } from "@/routes/components/manga/reader/chrome.reader";
import { ReaderAutoIndicator } from "@/routes/components/manga/reader/autoIndicator.reader";
import { PageIndicator } from "@/routes/components/manga/reader/pageIndicator.reader";
import { ReaderToolbar } from "@/routes/components/manga/reader/toolbar.reader";
import { settingsAtoms } from "@/store/settings.store";
import NovelPreferences, { novelSurround } from "./appearance.novel";

const NOVEL_READER_KEYS = MANGA_READER_HOTKEYS.filter(
  ({ id }) => id === "up" || id === "down" || id === "close"
);

export function novelChapterLabel(item: MangaChapter, t: ReturnType<typeof useI18n>["t"]) {
  return item.volume
    ? t("manga.novel.chapterLabel", { volume: item.volume, number: item.number })
    : t("manga.details.chapter", { number: item.number });
}

function Translations({
  versions,
  active,
  open,
  onToggle,
  onPick,
}: {
  versions: MangaChapter[];
  active: string;
  open: boolean;
  onToggle: () => void;
  onPick: (chapter: MangaChapter) => void;
}) {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  useDismissOnOutside(open, root, onToggle);

  return (
    <div ref={root} className="relative">
      <Button
        variant="ghost"
        size="icon"
        className={readerButton}
        aria-expanded={open}
        hint={t("manga.novel.chooseTranslation")}
        onClick={onToggle}
      >
        <Languages aria-hidden />
      </Button>
      {open && (
        <div
          data-reader-ui
          className="ui-panel text-text absolute top-full right-0 z-(--z-raised) mt-1 flex max-h-72 w-56 flex-col text-xs"
        >
          <div className="ui-titlebar">{t("manga.novel.chooseTranslation")}</div>
          <ul className="min-h-0 overflow-y-auto p-1">
            {versions.map((row) => (
              <li key={row.id}>
                <Button
                  variant={row.id === active ? "outline" : "default"}
                  disabled={row.locked}
                  aria-current={row.id === active ? "true" : undefined}
                  className="w-full justify-start whitespace-normal"
                  onClick={() => onPick(row)}
                >
                  {row.group ?? `#${row.branch ?? row.id}`}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function NovelChrome({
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
  const { t } = useI18n();
  useOverlayDialog(true);
  const titleBar = useCell(settingsAtoms.customTitleBarEnabled);
  const appearance = useCell(settingsAtoms.novelReader);
  const animated = useCell(settingsAtoms.mangaReaderAnimated);
  const always = useCell(settingsAtoms.mangaBottomBarAlways);
  const scrollFade = useCell(settingsAtoms.scrollFade);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const attachDialog = useCallback((element: HTMLDialogElement | null) => {
    dialogRef.current = element;
    setDialog(element);
  }, []);
  const [settings, setSettings] = useState(false);
  const [target, setTarget] = useState<number | null>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const {
    chaptersOpen,
    chapterButton,
    openChapterPicker,
    pagePicker,
    pageButton,
    openPagePicker,
    closeOverlay,
  } = useReaderOverlays();
  const blocked = settings || chaptersOpen || pagePicker || target !== null;
  const bar = useReaderBar({ always, pinned: blocked });
  const bottom = useReaderBar({ always, pinned: pagePicker });
  const chapters = useMemo(
    () =>
      groups.flatMap((rows) => {
        const row = rows.find((item) => !item.locked);

        return row ? [row] : [];
      }),
    [groups]
  );

  useEffect(() => {
    if (!dialog) return;

    if (!dialog.open) dialog.showModal();
    const frame = requestAnimationFrame(() => dialog.focus());

    return () => cancelAnimationFrame(frame);
  }, [dialog]);

  const nextVersion = groups[group - 1]?.find(
    (row) => row.branch === chapter.branch && !row.locked
  );
  const auto = useReaderAutoScroll(dialogRef, {
    ready,
    text: true,
    end: true,
    blocked,
    next: nextVersion ? () => onPick(nextVersion) : undefined,
  });

  useReaderZoomShortcuts(dialogRef, true);
  useReaderScrollFade(dialogRef, { enabled: scrollFade, ready });
  useReaderHistoryControls(dialogRef, blocked, (delta) => {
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

  return (
    <dialog
      ref={attachDialog}
      tabIndex={-1}
      aria-label={t("manga.novel.readerTitle")}
      className="fixed inset-0 m-0 h-dvh max-h-none w-dvw max-w-none overflow-clip border-0 p-0 backdrop:bg-black"
      style={novelSurround(appearance)}
      data-hotkeys-disabled
      data-vim-layer
      onCancel={(event) => {
        event.preventDefault();

        if (!selectOpen()) closeLayer();
      }}
      onPointerMove={(event) => {
        if (event.clientY <= READER_TOP_BAR_REVEAL_ZONE) bar.reveal();

        if (event.clientY >= window.innerHeight - READER_BOTTOM_BAR_REVEAL_ZONE) bottom.reveal();
      }}
      onFocus={() => bar.reveal()}
    >
      <SelectPortalContainerContext.Provider value={dialog}>
        <div className="flex h-full min-h-0 flex-col">
          {titleBar && <TitleBar title="iluhaAnime" />}
          <div className="relative flex min-h-0 flex-1 flex-col">
            {children}
            <ReaderToolbar
              title={title}
              sourceName="RanobeLib"
              controls={bar.shown}
              onHoverStart={() => bar.hold()}
              onHoverEnd={() => bar.release()}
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
                    onToggle={() => setTarget(target === null ? group : null)}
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
              onPrevious={() => go(group + 1)}
              onNext={() => go(group - 1)}
              previousEnabled={previous}
              nextEnabled={next}
              settings={settings}
              settingsButton={settingsButton}
              onToggleSettings={() => (settings ? closeSettings() : setSettings(true))}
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
                  onPointerEnter={() => bottom.hold()}
                  onPointerLeave={() => bottom.release()}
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
                    onJump={(index) => onJumpPosition(index * 5)}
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
                onAutoToggle={() => {
                  closeSettings();
                  auto.toggle();
                }}
              />
            )}
          </div>
        </div>
      </SelectPortalContainerContext.Provider>
    </dialog>
  );
}
