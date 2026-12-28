import { ExternalLink, Info } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { torrentApi } from "@/api/torrent.api";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useTorrentCover } from "@/hooks/search/cover.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { buildTorrentView } from "@/lib/torrent/torrent.details.utils";
import {
  buildDetailTabs,
  detailsErrorText,
  heroPoster,
  isExtraMetadataField,
  lightboxImage,
  lightboxPager,
  openOriginalUrl,
  resolveActiveTab,
} from "@/lib/torrent/torrent.details.modal.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { settingsAtoms } from "@/store/settings.store";
import { searchProxyUrl } from "@/lib/core/system/proxy.utils";
import type { ImageLightbox } from "@/types/core/details.modal";
import type { DetailsTab } from "@/types/core/panels.details";
import type { TorrentDetailsProps as Props } from "@/types/search/search";
import type { Anime } from "@/types/torrent/torrent";

import Hero from "@/routes/components/search/default/details/hero.details";
import { DetailsError } from "@/routes/components/search/default/details/modal/error.modal";
import { DetailsLightbox } from "@/routes/components/search/default/details/modal/lightbox.modal";
import { DetailsLoading } from "@/routes/components/search/default/details/modal/loading.modal";
import { DetailsTabPanels } from "@/routes/components/search/default/details/modal/tab.panels.modal";
import { DetailsTabBar } from "@/routes/components/search/default/details/panels/tab.bar.panels";

const renderParts = { part1: renderPart1 };
function TorrentDetailsModal({
  item,
  source,
  magnets,
  loadingMagnet,
  onClose,
  onCopyMagnet,
  onOpenMagnet,
  onDownload,
}: Props) {
  const { t } = useI18n();
  const sourceProxies = useCell(settingsAtoms.searchProxyUrls);
  const sourceProxy = searchProxyUrl(sourceProxies, source) ?? "";
  const [tab, setTab] = useState<DetailsTab>("description");
  const [lightbox, setLightbox] = useState<ImageLightbox | null>(null);

  const detailUrl = item.link;

  const detailsQuery = useAppQuery("slow", {
    queryKey: queryKeys.torrentDetails(source, detailUrl, sourceProxy),
    queryFn: () => torrentApi.getTorrentDetails(source, detailUrl, sourceProxy || undefined),
  });
  const info = detailsQuery.data ?? null;
  const loading = detailsQuery.isLoading;
  const error = detailsErrorText(detailsQuery.error);

  const view = useMemo<import("@/types/torrent/torrent").TorrentView | null>(
    () => (info ? buildTorrentView(info, item, magnets, source) : null),
    [info, item, magnets, source],
  );

  const actionItem = useMemo<Anime>(
    () => ({
      ...item,
      title: view?.title || item.title,
      magnet: view?.magnet || item.magnet,
      torrent: view?.torrentUrl || item.torrent,
      size: view?.size || item.size,
      seeders: view?.seeders ?? item.seeders,
      leechers: view?.leechers ?? item.leechers,
      category: view?.category || item.category,
    }),
    [item, view],
  );

  const metadataFields = useMemo<import("@/types/torrent/torrent").TorrentDetailField[]>(
    () => (view?.fields ?? []).filter(isExtraMetadataField),
    [view],
  );
  const descriptionImages = useMemo<string[]>(
    () =>
      (view?.descriptionBlocks ?? [])
        .filter((block) => block.kind === "image")
        .map((block) => block.src),
    [view],
  );
  const openZoom = useCallback<(images: string[], url: string) => void>(
    (images: string[], url: string) => {
      const index = images.indexOf(url);
      setLightbox({ images, index: Math.max(0, index) });
    },
    [],
  );
  const tabs = useMemo<import("@/types/core/panels.details").DetailsTabEntry[]>(
    () => (view ? buildDetailTabs(view, t) : []),
    [t, view],
  );
  const activeTab = resolveActiveTab(tabs, tab);
  const busy = loadingMagnet[item.link] ?? false;
  const coverMode = useCell(settingsAtoms.torrentCoverMode);
  const cover = useTorrentCover(item.title, {
    source,
    url: detailUrl,
    pageUrl: item.website,
    mode: coverMode,
  });
  const poster = coverMode === "off" ? null : heroPoster(view, cover.coverUrl, cover.remoteUrl);
  const hidePoster = coverMode === "off" || (coverMode === "pages" && poster === null);
  const openOriginal = () => {
    ignore(openOriginalUrl(source, item, view, detailUrl));
  };

  return (
    <renderParts.part1
      lightbox={lightbox}
      t={t}
      view={view}
      item={item}
      onClose={onClose}
      setLightbox={setLightbox}
      openOriginal={openOriginal}
      loading={loading}
      error={error}
      detailsQuery={detailsQuery}
      actionItem={actionItem}
      source={source}
      busy={busy}
      poster={poster}
      hidePoster={hidePoster}
      onCopyMagnet={onCopyMagnet}
      onOpenMagnet={onOpenMagnet}
      onDownload={onDownload}
      openZoom={openZoom}
      tabs={tabs}
      activeTab={activeTab}
      setTab={setTab}
      metadataFields={metadataFields}
      descriptionImages={descriptionImages}
    />
  );
}

export default TorrentDetailsModal;

function renderPart1({
  lightbox,
  t,
  view,
  item,
  onClose,
  setLightbox,
  openOriginal,
  loading,
  error,
  detailsQuery,
  actionItem,
  source,
  busy,
  poster,
  hidePoster,
  onCopyMagnet,
  onOpenMagnet,
  onDownload,
  openZoom,
  tabs,
  activeTab,
  setTab,
  metadataFields,
  descriptionImages,
}: {
  lightbox: import("@/types/core/details.modal").ImageLightbox | null;
  t: ReturnType<typeof useI18n>["t"];
  view: import("@/types/torrent/torrent").TorrentView | null;
  item: import("@/types/torrent/torrent").Anime;
  onClose: () => void;
  setLightbox: React.Dispatch<
    React.SetStateAction<import("@/types/core/details.modal").ImageLightbox | null>
  >;
  openOriginal: () => void;
  loading: boolean;
  error: string | null;
  detailsQuery:
    | import("../../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").Zt<
        import("@/types/torrent/torrent").TorrentDetails,
        Error
      >
    | import("../../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").en<
        import("@/types/torrent/torrent").TorrentDetails,
        Error
      >
    | import("../../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").tn<
        import("@/types/torrent/torrent").TorrentDetails,
        Error
      >
    | import("../../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").B<
        import("@/types/torrent/torrent").TorrentDetails,
        Error
      >;
  actionItem: import("@/types/torrent/torrent").Anime;
  source: import("@/types/search/search").Source;
  busy: boolean;
  poster: string | null;
  hidePoster: boolean;
  onCopyMagnet: (item: import("@/types/torrent/torrent").Anime) => void;
  onOpenMagnet: (item: import("@/types/torrent/torrent").Anime) => void;
  onDownload: (item: import("@/types/torrent/torrent").Anime) => void;
  openZoom: (images: string[], url: string) => void;
  tabs: import("@/types/core/panels.details").DetailsTabEntry[];
  activeTab: import("@/types/core/panels.details").DetailsTab;
  setTab: React.Dispatch<React.SetStateAction<import("@/types/core/panels.details").DetailsTab>>;
  metadataFields: import("@/types/torrent/torrent").TorrentDetailField[];
  descriptionImages: string[];
}) {
  return (
    <Modal
      header={lightbox ? t("common.images") : view?.title || item.title}
      onClose={onClose}
      onBack={lightbox ? () => setLightbox(null) : undefined}
      pager={lightboxPager(lightbox, t("common.images"), setLightbox)}
      headerActions={
        <Button
          variant="bare"
          size="none"
          hint={t("search.details.open.source")}
          onClick={() => openOriginal()}
          className="windows95-active-border bg-primary text-text windows95-text flex size-5 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px"
        >
          <ExternalLink className="size-2.5" />
        </Button>
      }
      className="h-[92vh]"
      width="2xl"
      contentClassName="gap-2 p-2"
    >
      {loading && <DetailsLoading />}

      {error && !loading && (
        <DetailsError
          error={error}
          onRetry={() => detailsQuery.refetch()}
          onOpenOriginal={openOriginal}
        />
      )}

      {lightbox ? (
        <DetailsLightbox url={lightboxImage(lightbox)} />
      ) : (
        view &&
        !loading && (
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Hero
              view={view}
              item={actionItem}
              source={source}
              busy={busy}
              poster={poster}
              hidePoster={hidePoster}
              onCopyMagnet={onCopyMagnet}
              onOpenMagnet={onOpenMagnet}
              onDownload={onDownload}
              onOpenOriginal={openOriginal}
              onZoom={(url) => openZoom([url], url)}
            />

            {view.notice && (
              <div className="windows95-border flex items-start gap-1 bg-yellow-100 p-1 text-xs text-black">
                <Info className="mt-0.5 size-3 shrink-0" />
                <span className="windows95-text whitespace-pre-wrap">{view.notice}</span>
              </div>
            )}

            <DetailsTabBar tabs={tabs} activeTab={activeTab} title={view.title} onSelect={setTab} />

            <DetailsTabPanels
              view={view}
              activeTab={activeTab}
              metadataFields={metadataFields}
              onZoom={(url) => openZoom(descriptionImages, url)}
              onZoomScreenshot={(url) => openZoom(view.screenshots, url)}
            />
          </div>
        )
      )}
    </Modal>
  );
}
