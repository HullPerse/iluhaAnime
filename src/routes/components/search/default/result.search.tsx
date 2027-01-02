import type { BaseUIEvent } from "@base-ui/react/types";
import type { MouseEvent as ReactMouseEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { useCallback, memo, useState } from "react";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { SOURCE_INFOS } from "@/config/search/search.sources.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useOnScreen } from "@/hooks/intersection.hook";
import { useCoverMode } from "@/hooks/search/cover.context";
import { resetCoverSearchCache, useTorrentCover } from "@/hooks/search/cover.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { detectLanguages, formatReleaseAge, formatSize } from "@/lib/search/search.format.utils";
import { getLanguageColors } from "@/lib/core/text/results.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { coverVisual } from "@/lib/torrent/cover.visual.utils";
import TorrentActions from "@/routes/components/search/default/actions.search";
import CoverCorrectionModal from "@/routes/components/search/default/correction.search";
import { removeResolvedCover } from "@/store/cover.store";
import type { Anime } from "@/types/torrent/torrent";

const COVER_VIEW_OPTIONS = {
  rootSelector: "[data-scroll-root]",
  rootMargin: "200px 0px",
};

function SearchResultItem({
  item,
  source,
  busy,
  onCopyMagnet,
  onOpenMagnet,
  onDownload,
  onOpenLink,
  onOpenDetails,
}: {
  item: Anime;
  source: string;
  busy: boolean;
  onCopyMagnet: (item: Anime) => void;
  onOpenMagnet: (item: Anime) => void;
  onDownload: (item: Anime) => void;
  onOpenLink: (item: Anime) => void;
  onOpenDetails: (item: Anime) => void;
}) {
  const colors = getLanguageColors();
  const { t } = useI18n();
  const sourceInfo = SOURCE_INFOS.find((info) => info.value === source);
  const sourceLabel = sourceInfo?.label ?? source;
  const hasMagnet = Boolean(item.magnet) || source === "rutracker";
  const releaseAge = formatReleaseAge(item.date);
  const [correcting, setCorrecting] = useState<boolean>(false);
  const [rootRef, onScreen] = useOnScreen<HTMLElement>(COVER_VIEW_OPTIONS);
  const coverMode = useCoverMode();
  const cover = useTorrentCover(item.title, {
    source,
    url: item.link,
    pageUrl: item.website,
    mode: coverMode,
    forceCascade: correcting,
    enabled: onScreen || correcting,
  });
  const visual = coverVisual(cover, coverMode);
  const coverTitle: Record<string, string> = {
    override: t("search.cover.correct.manual"),
    page: t("search.cover.page.poster"),
  };
  const queryClient = useQueryClient();
  const refreshCover = () => {
    removeResolvedCover(cover.coverKey);
    resetCoverSearchCache();
    ignore(
      queryClient.invalidateQueries({ queryKey: queryKeys.coverResolveScope(cover.coverKey) }),
    );
  };

  const total = item.seeders + item.leechers;
  const share = total > 0 ? Math.round((item.seeders / total) * 100) : 0;

  const handleContextMenu = useCallback<
    (event: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void
  >(
    (event) => {
      event.preventDefault();
      setCorrecting(true);
    },
    [setCorrecting],
  );
  const handleOpenDetails = useCallback<() => void>(
    () => onOpenDetails(item),
    [onOpenDetails, item],
  );
  const handleOpenLink = useCallback<() => void>(() => onOpenLink(item), [onOpenLink, item]);
  const handleSetCorrecting = useCallback<() => void>(() => setCorrecting(false), [setCorrecting]);

  return (
    <article
      ref={rootRef}
      className="windows95-active-border bg-primary flex min-w-0 flex-col gap-1 p-1.5"
    >
      <renderParts.part1
        visual={visual}
        t={t}
        refreshCover={refreshCover}
        handleContextMenu={handleContextMenu}
        coverTitle={coverTitle}
        cover={cover}
        sourceLabel={sourceLabel}
        sourceInfo={sourceInfo}
        item={item}
        colors={colors}
        handleOpenDetails={handleOpenDetails}
        releaseAge={releaseAge}
        share={share}
        busy={busy}
      />
      <renderParts.part2
        busy={busy}
        hasMagnet={hasMagnet}
        item={item}
        onCopyMagnet={onCopyMagnet}
        onOpenMagnet={onOpenMagnet}
        onDownload={onDownload}
        handleOpenLink={handleOpenLink}
        t={t}
        correcting={correcting}
        cover={cover}
        handleSetCorrecting={handleSetCorrecting}
      />
    </article>
  );
}

export default memo(SearchResultItem);

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  visual,
  t,
  refreshCover,
  handleContextMenu,
  coverTitle,
  cover,
  sourceLabel,
  sourceInfo,
  item,
  colors,
  handleOpenDetails,
  releaseAge,
  share,
  busy,
}: {
  visual: import("@/types/search/cover.visual").CoverVisual;
  t: ReturnType<typeof useI18n>["t"];
  refreshCover: () => void;
  handleContextMenu: (
    event: import("../../../../../node_modules/@base-ui/react/types/index").BaseUIEvent<
      React.MouseEvent<HTMLButtonElement, MouseEvent>
    >,
  ) => void;
  coverTitle: Record<string, string>;
  cover: import("@/types/search/search.cover").TorrentCoverState;
  sourceLabel: string;
  sourceInfo: import("@/types/search/search").SourceInfo | undefined;
  item: import("@/types/torrent/torrent").Anime;
  colors: Record<string, string>;
  handleOpenDetails: () => void;
  releaseAge: string | null;
  share: number;
  busy: boolean;
}) {
  return (
    <>
      <div className="flex items-start gap-2">
        {visual.mode === "waiting" ? (
          <div
            className="border-muted bg-surface h-40 w-28 shrink-0 animate-pulse border"
            aria-hidden
          />
        ) : (
          visual.mode === "show" && (
            <Button
              variant="bare"
              size="none"
              hint={t("search.cover.refresh")}
              className="border-muted h-40 w-28 shrink-0 cursor-pointer border p-0 hover:brightness-110"
              onClick={refreshCover}
              onContextMenu={handleContextMenu}
              data-vim-contextmenu="cover"
            >
              <ImageComponent
                src={visual.src}
                alt=""
                title={coverTitle[cover.status]}
                className="h-full w-full object-cover"
              />
            </Button>
          )
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-1">
            <span className="windows95-font bg-secondary text-title-text px-1 text-xs">
              {sourceLabel}
              {sourceInfo?.nsfw && <span className="text-destructive font-bold">[NSFW]</span>}
            </span>
            {detectLanguages(item.title).map((l) => (
              <span
                key={l.code}
                className={cn(
                  "windows95-font px-1 text-xs",
                  colors[l.code] || "bg-muted text-white",
                )}
              >
                {l.label}
              </span>
            ))}
          </div>
          <h3 className="windows95-text leading-snug font-bold">
            <Button
              variant="bare"
              size="none"
              className="line-clamp-2 w-full cursor-pointer text-left whitespace-normal hover:underline"
              onClick={handleOpenDetails}
              data-vim-target="result-title"
              title={item.title}
            >
              {item.title}
            </Button>
          </h3>
          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
            <span className="windows95-text text-xs">
              <span className="text-hint">{t("search.details.size")}: </span>
              {formatSize(item.size) || "-"}
            </span>
            <span className="windows95-text text-xs">
              <span className="text-hint">S: </span>
              <span className="text-success">{item.seeders}</span>
            </span>
            <span className="windows95-text text-xs">
              <span className="text-hint">L: </span>
              <span className="text-destructive">{item.leechers}</span>
            </span>
            {releaseAge && (
              <span className="windows95-text text-hint text-xs" title={item.date}>
                {releaseAge}
              </span>
            )}
          </div>
          <div
            className="border-muted bg-surface mt-0.5 h-2 w-full border"
            role="img"
            aria-label={`seeders ${item.seeders}, leechers ${item.leechers}`}
            title={`seeders ${item.seeders}, leechers ${item.leechers}`}
          >
            <div className="bg-success h-full" style={{ width: `${share}%` }} />
          </div>
        </div>
      </div>

      {busy && (
        <div className="flex items-center gap-1">
          <SmallLoader size={3} />
          <span className="windows95-text">{t("search.loading.magnet")}</span>
        </div>
      )}
    </>
  );
}

function renderPart2({
  busy,
  hasMagnet,
  item,
  onCopyMagnet,
  onOpenMagnet,
  onDownload,
  handleOpenLink,
  t,
  correcting,
  cover,
  handleSetCorrecting,
}: {
  busy: boolean;
  hasMagnet: boolean;
  item: import("@/types/torrent/torrent").Anime;
  onCopyMagnet: (item: import("@/types/torrent/torrent").Anime) => void;
  onOpenMagnet: (item: import("@/types/torrent/torrent").Anime) => void;
  onDownload: (item: import("@/types/torrent/torrent").Anime) => void;
  handleOpenLink: () => void;
  t: ReturnType<typeof useI18n>["t"];
  correcting: boolean;
  cover: import("@/types/search/search.cover").TorrentCoverState;
  handleSetCorrecting: () => void;
}) {
  return (
    <>
      {!busy && hasMagnet && (
        <TorrentActions
          item={item}
          busy={busy}
          onCopyMagnet={onCopyMagnet}
          onOpenMagnet={onOpenMagnet}
          onDownload={onDownload}
          label={item.title}
        />
      )}
      {!busy && !hasMagnet && item.link && (
        <Button
          onClick={handleOpenLink}
          className="windows95-active-border bg-primary windows95-text text-text inline-flex cursor-pointer items-center gap-0.5 px-2 py-0.5 no-underline"
        >
          <ImageComponent src="/images/w2k_globe.ico" alt="" className="size-4" />
          {t("search.open")}
        </Button>
      )}
      {correcting && (
        <CoverCorrectionModal
          torrentTitle={item.title}
          cover={cover}
          onClose={handleSetCorrecting}
        />
      )}
    </>
  );
}
