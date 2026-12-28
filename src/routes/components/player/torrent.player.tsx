import type { QueryObserverResult } from "@tanstack/react-query";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useCallback, useMemo, useRef } from "react";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import { TORRENT_RESIZE_STEP } from "@/config/torrent/torrents.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useTorrentInAppPlayer } from "@/hooks/player/in.app.player.hook";
import { useTorrentCardResize } from "@/hooks/torrent.resize.hook";
import { isVideoFileName } from "@hullperse/hp_utils/media/parse";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { isCheckingFiles } from "@/lib/torrent/torrent.common.utils";
import { invokeValidated } from "@/lib/core/system/invoke.utils";
import { FileEntryListSchema } from "@/schemas/file.index.schema";
import { settingsAtoms } from "@/store/settings.store";
import type { VideoFileEntry } from "@/types/core/fs";
import type { TorrentPlayerProps as Props } from "@/types/player/player";

import TorrentFilesSection from "@/routes/components/torrent/file.torrent";
import SectionActions from "./section.actions.player";
import { TorrentPendingState } from "@/routes/components/torrent/sections/pending.sections";

const renderParts = { part1: renderPart1 };
function TorrFilesPlayerSec({
  item,
  files,
  isExpanded,
  torrentLoading,
  onToggleExpand,
  hideHeader,
}: Props) {
  const { data = [], refetch } = useAppQuery("slow", {
    queryKey: queryKeys.extraFiles(item.save_dir),
    queryFn: () =>
      invokeValidated<VideoFileEntry[]>(
        "scan_extra_files",
        FileEntryListSchema,
        { path: item.save_dir },
      ).then((result) => result.map((f) => ({ name: f.name, size: f.size, fullPath: f.path }))),
    enabled: !!item.save_dir,
  });

  const handleUpscaleDone = useCallback<() => void>(() => {
    refetch();
  }, [refetch]);

  const { t } = useI18n();
  const videoExtensions = useCell(settingsAtoms.videoExtensions);
  const rootRef = useRef<HTMLElement>(null);
  const { listHeight, beginDrag, adjust } = useTorrentCardResize(item.info_hash, rootRef);

  const playable = useMemo<import("@/types/torrent/torrent").TorrentFileInfo[]>(
    () =>
      (files ?? []).filter(
        (file) => file.completed && file.size > 0 && isVideoFileName(file.name, videoExtensions),
      ),
    [files, videoExtensions],
  );

  const openInAppPlayer = useTorrentInAppPlayer(
    playable,
    item.save_dir,
    data.map((entry: { fullPath: string }) => entry.fullPath),
    item.id,
  );

  const hasFiles = playable.length > 0;
  const hasExtras = data.length > 0;
  const hasContent = hasFiles || hasExtras;
  const filesLoading = torrentLoading && !files;
  const contentReady = !filesLoading && hasContent;
  const pendingState = !filesLoading && !hasContent && Boolean(files);
  const counts = [
    hasFiles ? t("player.files.count", { count: playable.length }) : "",
    hasExtras ? t("player.files.upscales", { count: data.length }) : "",
  ]
    .filter(Boolean)
    .join(" ");

  const handleRefetch = useCallback<
    () => Promise<QueryObserverResult<{ name: string; size: number; fullPath: string }[], Error>>
  >(() => refetch(), [refetch]);
  const handleRefresh = useCallback<
    () => Promise<QueryObserverResult<{ name: string; size: number; fullPath: string }[], Error>>
  >(() => refetch(), [refetch]);
  const handleKeyDown = useCallback<(event: ReactKeyboardEvent<HTMLDivElement>) => void>(
    (event) => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      adjust((event.key === "ArrowUp" ? -1 : 1) * TORRENT_RESIZE_STEP);
    },
    [adjust],
  );

  return (
    <renderParts.part1
      rootRef={rootRef}
      hideHeader={hideHeader}
      item={item}
      filesLoading={filesLoading}
      t={t}
      contentReady={contentReady}
      isExpanded={isExpanded}
      counts={counts}
      onToggleExpand={onToggleExpand}
      handleRefetch={handleRefetch}
      playable={playable}
      listHeight={listHeight}
      data={data}
      handleUpscaleDone={handleUpscaleDone}
      openInAppPlayer={openInAppPlayer}
      pendingState={pendingState}
      handleRefresh={handleRefresh}
      hasContent={hasContent}
      beginDrag={beginDrag}
      handleKeyDown={handleKeyDown}
    />
  );
}

export default TorrFilesPlayerSec;

function renderPart1({
  rootRef,
  hideHeader,
  item,
  filesLoading,
  t,
  contentReady,
  isExpanded,
  counts,
  onToggleExpand,
  handleRefetch,
  playable,
  listHeight,
  data,
  handleUpscaleDone,
  openInAppPlayer,
  pendingState,
  handleRefresh,
  hasContent,
  beginDrag,
  handleKeyDown,
}: {
  rootRef: React.RefObject<HTMLElement | null>;
  hideHeader: boolean | undefined;
  item: import("@/types/torrent/torrent").TorrentInfo;
  filesLoading: boolean;
  t: ReturnType<typeof useI18n>["t"];
  contentReady: boolean;
  isExpanded: boolean;
  counts: string;
  onToggleExpand: () => void;
  handleRefetch: () => Promise<
    import("../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").rn<
      { name: string; size: number; fullPath: string }[],
      Error
    >
  >;
  playable: import("@/types/torrent/torrent").TorrentFileInfo[];
  listHeight: number | undefined;
  data: { name: string; size: number; fullPath: string }[];
  handleUpscaleDone: () => void;
  openInAppPlayer: (clickedFullPath: string) => void;
  pendingState: boolean;
  handleRefresh: () => Promise<
    import("../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").rn<
      { name: string; size: number; fullPath: string }[],
      Error
    >
  >;
  hasContent: boolean;
  beginDrag: (event: { clientY: number; preventDefault: () => void }) => void;
  handleKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
}) {
  return (
    <section ref={rootRef} className="windows95-active-border bg-primary flex flex-col gap-1">
      {!hideHeader && (
        <div className="bg-secondary text-title-text flex items-center gap-1 px-1">
          <span className="windows95-text line-clamp-1 flex-1 py-0.5 font-bold">{item.name}</span>
        </div>
      )}

      {filesLoading && (
        <div className="windows95-text flex items-center gap-1 px-0.5 py-0.5">
          <SmallLoader size={3} />
          <span className="text-xs">
            {isCheckingFiles(item) ? t("torrent.checking.files") : t("player.files.loading")}
          </span>
        </div>
      )}
      {contentReady && (
        <section className="flex flex-col gap-1">
          <div className="windows95-text flex w-full items-center gap-1 text-left select-none">
            <Button
              variant="bare"
              size="none"
              aria-expanded={isExpanded}
              aria-label={counts}
              className="windows95-text hover:bg-surface focus-visible:outline-text flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-left focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
              onClick={onToggleExpand}
            >
              {isExpanded ? (
                <ChevronDown className="size-3" />
              ) : (
                <ChevronRight className="size-3" />
              )}
              {counts}
            </Button>
            <SectionActions onRefresh={handleRefetch} saveDir={item.save_dir} />
          </div>
          {isExpanded && (
            <TorrentFilesSection
              id={item.id}
              infoHash={item.info_hash}
              files={playable}
              type="player"
              path={item.save_dir}
              listHeight={listHeight}
              extraFiles={data}
              onUpscaleDone={handleUpscaleDone}
              onOpenInApp={openInAppPlayer}
            />
          )}
        </section>
      )}
      {pendingState && (
        <TorrentPendingState
          item={item}
          actions={<SectionActions onRefresh={handleRefresh} saveDir={item.save_dir} />}
        />
      )}

      {isExpanded && hasContent && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label={t("player.files.resize")}
          title={t("player.files.resize")}
          aria-valuenow={listHeight ? Math.round(listHeight) : undefined}
          tabIndex={-1}
          data-vim-target="resize"
          className="bg-surface hover:bg-highlight focus-visible:outline-text h-1.5 shrink-0 cursor-s-resize touch-none select-none focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted"
          onMouseDown={beginDrag}
          onKeyDown={handleKeyDown}
        />
      )}

      {item.error && (
        <span className="text-destructive windows95-text flex w-full items-center gap-1">
          {item.error}
        </span>
      )}
    </section>
  );
}
