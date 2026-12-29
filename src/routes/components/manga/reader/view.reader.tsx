import TitleBar from "@/components/shared/titlebar.component";
import { SelectPortalBoxCtx } from "@/components/ui/select.portal.context";
import { useReaderView } from "@/hooks/manga/reader/view.hook";
import { closeReaderView } from "@/lib/manga/reader/close.utils";
import { readerColors } from "@/lib/manga/reader.utils";
import { ReaderAutoIndicator } from "@/routes/components/manga/reader/auto.indicator.reader";
import { ReaderToolbar } from "@/routes/components/manga/reader/toolbar.reader";
import { ReaderBottomBar } from "@/routes/components/manga/reader/bottom.bar.reader";
import { ReaderPreferences } from "@/routes/components/manga/reader/preferences.reader";
import { ReaderStage } from "@/routes/components/manga/reader/stage.reader";
import { AsuraMyAuthPrompt } from "@/routes/components/manga/sources/auth.prompt.sources";
import type { MangaReaderProps } from "@/types/ui/reader";

function MangaReader(props: MangaReaderProps) {
  const { title, chapters, onJump, chapterKey, previous, next, onClose } = props;
  const reader = useReaderView(props);

  return (
    <dialog
      ref={reader.attachReader}
      tabIndex={-1}
      aria-label={reader.t("manga.reader.title")}
      className="fixed inset-0 m-0 h-dvh max-h-none w-dvw max-w-none overflow-clip border-0 p-0 select-none backdrop:bg-black"
      style={readerColors(reader.background, reader.customBackground)}
      data-hotkeys-disabled
      data-vim-layer
      onCancel={(event) => {
        event.preventDefault();
        closeReaderView({
          closeOverlay: reader.closeOverlay,
          settings: reader.settings,
          closePreferences: reader.closePreferences,
          leave: reader.leave,
          onClose,
        });
      }}
      onPointerMove={reader.trackPointer}
      onFocus={reader.handleReveal}
      onWheel={reader.forwardWheel}
    >
      <SelectPortalBoxCtx.Provider value={reader.portalHost}>
        <div className="flex h-full min-h-0 flex-col">
          {reader.customTitleBarEnabled && <TitleBar title="iluhaAnime" />}
          <div className="relative min-h-0 flex-1">
            {reader.authRequired ? (
              <AsuraMyAuthPrompt onRetry={reader.handleRefetch} />
            ) : (
              <ReaderStage
                key={reader.stripRestart}
                data={reader.data}
                ready={reader.readerProgress.ready}
                strip={reader.strip}
                current={reader.page}
                initialOffset={reader.stripStart}
                jump={reader.stripJump}
                gap={reader.readerGap}
                mode={reader.mode}
                pair={reader.pair}
                spread={reader.spread}
                half={reader.half}
                inspect={reader.inspectPage}
                step={reader.step}
                failed={reader.error !== null}
                onRetry={reader.handleRetry}
                onPage={reader.handlePage}
                onLoad={reader.pageLoaded}
                onOffset={reader.handleOffset}
              />
            )}
            <ReaderAutoIndicator running={reader.auto.running} />
            <ReaderToolbar
              title={title}
              sourceName={reader.sourceName}
              controls={reader.controls}
              onHoverStart={reader.handleHold}
              onHoverEnd={reader.handleRelease}
              page={reader.page}
              count={reader.data?.count ?? 0}
              chapters={chapters}
              chapterKey={chapterKey}
              chaptersOpen={reader.chaptersOpen}
              chapterButton={reader.chapterButton}
              openChapterPicker={reader.openChapterPicker}
              onJumpChapter={(target) => reader.leave(() => onJump(target))}
              onBack={reader.handleLeave}
              onPrevious={reader.handlePrevious}
              onNext={reader.handleNext}
              previousEnabled={previous !== undefined}
              nextEnabled={next !== undefined}
              settings={reader.settings}
              settingsButton={reader.settingsButton}
              onToggleSettings={reader.handleToggleSettings}
              animated={reader.animated}
            />
            {reader.readerProgress.failed && (
              <p role="status" className="absolute top-14 right-2 bg-black p-1 text-xs text-white">
                {reader.t("manga.reader.positionFailed")}
              </p>
            )}
            {reader.settings && (
              <ReaderPreferences
                brightness={reader.brightness}
                autoMark={reader.autoMark}
                autoRunning={reader.auto.running}
                onAutoToggle={reader.handleToggle}
                onDisplayChange={reader.displayChanged}
                onClose={reader.closePreferences}
              />
            )}
            {reader.data && (
              <ReaderBottomBar
                page={reader.page}
                counter={reader.counter}
                count={reader.data.count}
                shown={reader.bottomBar.shown}
                onHoverStart={reader.handleHoverStart}
                onHoverEnd={reader.handleHoverEnd}
                pagePicker={reader.pagePicker}
                openPagePicker={reader.openPagePicker}
                pageButton={reader.pageButton}
                onJump={reader.handleJump}
                paged={!reader.strip}
                onStep={reader.step}
                rtl={reader.rtl}
              />
            )}
          </div>
        </div>
      </SelectPortalBoxCtx.Provider>
    </dialog>
  );
}

export default MangaReader;
