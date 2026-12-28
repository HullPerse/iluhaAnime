import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { openUrl } from "@tauri-apps/plugin-opener";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCell } from "@hullperse/hp_utils/react";
import { Check, ExternalLink, Info, Link2, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { newsApi } from "@/api/news.api";
import ContextMenu from "@/components/shared/context.menu.component";
import { TrailerEmbed } from "@/components/shared/lightbox/trailer.embed.media";
import { VkEmbed } from "@/components/shared/lightbox/vk.embed.media";
import Modal from "@/components/shared/modal.component";
import Section from "@/components/shared/section.component";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useImageMenuEntries } from "@/hooks/image.menu.hook";
import { useAnilistSignedIn } from "@/hooks/anilist/session.hook";
import { buildNewsLink } from "@/lib/core/system/deeplink.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { showError } from "@/lib/core/ui/notification.utils";
import { settingsAtoms } from "@/store/settings.store";
import { LOCAL_TIME_ZONE } from "@/lib/core/text/time.utils";
import type { NewsAttachment, NewsItem, NewsReaderMode } from "@/types/news/news";

import AniListDetailModal from "@/routes/components/anilist/detail/modal.detail";
import ContentNews from "@/routes/components/news/content.news";
import MediaNews from "@/routes/components/news/media.news";

const imageUrl = (attachment: NewsAttachment): string =>
  attachment.fullUrl ?? attachment.previewUrl;

const handleTag: () => undefined = () => undefined;
const handleGenre: () => undefined = () => undefined;

function ReaderNews({
  item,
  page,
  onClose,
}: {
  item: NewsItem;
  page: number;
  onClose: () => void;
}) {
  const {
    t,
    mode,
    setMode,
    linkCopied,
    handleCopyLink,
    stamp,
    images,
    imageUrls,
    imageMenuEntries,
    handleOpenExternal,
    signedIn,
    animeLinkPending,
    animeDetailId,
    linkedAnimeId,
    handleOpenAniList,
    back,
    handleBack,
  } = useLogicPart1({ item, page });

  if (animeDetailId !== null) {
    return (
      <AniListDetailModal
        animeId={animeDetailId}
        isLoggedIn={signedIn}
        onTag={handleTag}
        onGenre={handleGenre}
        onBack={handleBack}
        onClose={onClose}
      />
    );
  }

  if (mode.kind === "image") {
    const step = (delta: number) => () =>
      setMode((prev) =>
        prev.kind !== "image"
          ? prev
          : {
              ...prev,
              index: (prev.index + delta + prev.images.length) % prev.images.length,
            },
      );
    const current = mode.images.at(mode.index) ?? "";

    return (
      <Modal
        header={t("news.images")}
        onClose={onClose}
        onBack={back}
        pager={
          mode.images.length > 1
            ? {
                index: mode.index,
                total: mode.images.length,
                label: t("news.images"),
                onPrevious: step(-1),
                onNext: step(1),
              }
            : undefined
        }
        width="2xl"
      >
        <ContextMenu entries={imageMenuEntries}>
          <div className="windows95-border h-[62vh] w-full overflow-auto bg-black/20">
            <ImageComponent
              key={current}
              src={current}
              alt=""
              className="h-full w-full"
              type="contain"
            />
          </div>
        </ContextMenu>
      </Modal>
    );
  }

  if (mode.kind === "youtube") {
    return (
      <Modal header={item.title} onClose={onClose} onBack={back} width="lg">
        <TrailerEmbed
          youtubeId={mode.youtubeId}
          title={item.title}
          className="aspect-video w-full"
        />
      </Modal>
    );
  }

  if (mode.kind === "vk") {
    return (
      <Modal header={item.title} onClose={onClose} onBack={back} width="lg">
        <VkEmbed embedUrl={mode.url} title={item.title} className="aspect-video w-full" />
        <div className="flex justify-end">
          <Button className="h-5 px-1 text-xs" onClick={() => handleOpenExternal(mode.pageUrl)}>
            {t("news.openVideo")}
          </Button>
        </div>
      </Modal>
    );
  }

  const cover = images.at(0);

  return (
    <Modal
      header={item.title}
      onClose={onClose}
      width="xl"
      headerActions={
        <>
          {linkedAnimeId !== null && (
            <Button
              variant="bare"
              size="none"
              hint={t("news.anilist")}
              className="windows95-active-border bg-primary text-text windows95-text flex size-5 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px"
              disabled={animeLinkPending}
              onClick={handleOpenAniList}
            >
              {animeLinkPending ? (
                <LoaderCircle className="size-2.5 animate-spin" />
              ) : (
                <Info className="size-2.5" />
              )}
            </Button>
          )}
          <Button
            variant="bare"
            size="none"
            className="windows95-active-border bg-primary text-text windows95-text flex size-5 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px"
            title={linkCopied ? t("news.share.copied") : t("news.share")}
            aria-label={t("news.share")}
            onClick={handleCopyLink}
          >
            {linkCopied ? <Check className="size-2.5" /> : <Link2 className="size-2.5" />}
          </Button>
          <Button
            variant="bare"
            size="none"
            hint={t("news.openSite")}
            className="windows95-active-border bg-primary text-text windows95-text flex size-5 cursor-pointer items-center justify-center hover:brightness-110 active:translate-x-px active:translate-y-px"
            onClick={() => handleOpenExternal(item.siteUrl)}
          >
            <ExternalLink className="size-2.5" />
          </Button>
        </>
      }
    >
      <renderParts.part1
        cover={cover}
        t={t}
        setMode={setMode}
        imageUrls={imageUrls}
        item={item}
        stamp={stamp}
        handleOpenExternal={handleOpenExternal}
      />

      <renderParts.part2 item={item} t={t} setMode={setMode} />
    </Modal>
  );
}

export default ReaderNews;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  cover,
  t,
  setMode,
  imageUrls,
  item,
  stamp,
  handleOpenExternal,
}: {
  cover: import("@/types/news/news").NewsAttachment | undefined;
  t: ReturnType<typeof useI18n>["t"];
  setMode: React.Dispatch<React.SetStateAction<import("@/types/news/news").NewsReaderMode>>;
  imageUrls: string[];
  item: import("@/types/news/news").NewsItem;
  stamp: string;
  handleOpenExternal: (url: string) => void;
}) {
  return (
    <>
      {cover && (
        <Button
          variant="bare"
          size="none"
          className="windows95-border h-64 w-full cursor-zoom-in overflow-hidden bg-black"
          aria-label={t("news.openImage")}
          onClick={() => setMode({ kind: "image", images: imageUrls, index: 0 })}
        >
          <ImageComponent src={cover.previewUrl} alt="" className="h-full w-full" />
        </Button>
      )}

      <div className="windows95-active-border bg-field w-full p-3">
        <div className="flex max-w-[76ch] flex-col gap-2">
          <h2 className="windows95-text text-text m-0 text-sm leading-snug font-bold">
            {item.title}
          </h2>
          <span className="windows95-text text-hint">{stamp}</span>
          <ContentNews blocks={item.blocks} onOpen={handleOpenExternal} />
        </div>
      </div>
    </>
  );
}

function renderPart2({
  item,
  t,
  setMode,
}: {
  item: import("@/types/news/news").NewsItem;
  t: ReturnType<typeof useI18n>["t"];
  setMode: React.Dispatch<React.SetStateAction<import("@/types/news/news").NewsReaderMode>>;
}) {
  return (
    item.attachments.length > 0 && (
      <Section header={t("news.attachments")}>
        <MediaNews
          attachments={item.attachments}
          onOpenImage={(urls, index) => setMode({ kind: "image", images: urls, index })}
          onPlayYoutube={(youtubeId) => setMode({ kind: "youtube", youtubeId })}
          onOpenVk={(url, pageUrl) => setMode({ kind: "vk", url, pageUrl })}
        />
      </Section>
    )
  );
}

function useLogicPart1({
  item,
  page,
}: {
  item: import("@/types/news/news").NewsItem;
  page: number;
}) {
  const { t, locale } = useI18n();
  const [mode, setMode] = useState<NewsReaderMode>({ kind: "post" });
  const [linkCopied, setLinkCopied] = useState<boolean>(false);
  const copyTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );
  const handleCopyLink = useCallback<() => void>(() => {
    ignore(
      attempt(writeText(buildNewsLink(item.id, page))).then(([, error]) => {
        if (error !== null) reportBackgroundError("news.copy-link", error);

        return null;
      }),
    );
    setLinkCopied(true);

    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setLinkCopied(false), 1500);
  }, [item.id, page]);

  const stamp = useMemo<string>(
    () =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "long",
        timeStyle: "short",
        timeZone: LOCAL_TIME_ZONE,
      }).format(new Date(item.createdAt)),
    [item.createdAt, locale],
  );
  const images = useMemo<NewsAttachment[]>(
    () => item.attachments.filter((attachment) => attachment.kind === "image"),
    [item.attachments],
  );
  const imageUrls = useMemo<string[]>(() => images.map(imageUrl), [images]);
  const viewerImage = mode.kind === "image" ? (mode.images.at(mode.index) ?? null) : null;
  const imageMenuEntries = useImageMenuEntries(viewerImage, true);
  const handleOpenExternal = useCallback<(url: string) => void>((url: string): void => {
    ignore(
      attempt(openUrl(url)).then(([, error]) => {
        if (error !== null) reportBackgroundError("news.open-external", error);

        return null;
      }),
    );
  }, []);
  const newsProxyUrl = useCell(settingsAtoms.newsProxyUrl) ?? "";
  const anilistProxyUrl = useCell(settingsAtoms.anilistProxyUrl) ?? "";
  const signedIn = useAnilistSignedIn();
  const [animeLinkPending, setAnimeLinkPending] = useState<boolean>(false);
  const [animeDetailId, setAnimeDetailId] = useState<number | null>(null);
  const linkedAnimeId = item.linkedAnimeId ?? null;
  const handleOpenAniList = useCallback<() => void>((): void => {
    if (linkedAnimeId === null || animeLinkPending) return;
    setAnimeLinkPending(true);
    ignore(
      attempt(newsApi.animeLink(linkedAnimeId, newsProxyUrl || null, anilistProxyUrl || null)).then(
        ([link, error]) => {
          setAnimeLinkPending(false);

          if (error !== null) {
            reportBackgroundError("news.anilist-link", error);
            showError(t("common.error"), t("news.anilist.error"));

            return null;
          }

          if (link === null) {
            showError(t("common.error"), t("news.anilist.missing"));

            return null;
          }

          setAnimeDetailId(link.anilistId);

          return null;
        },
      ),
    );
  }, [anilistProxyUrl, animeLinkPending, linkedAnimeId, newsProxyUrl, t]);
  const back = () => setMode({ kind: "post" });

  const handleBack = useCallback<() => void>(() => setAnimeDetailId(null), [setAnimeDetailId]);

  return {
    t,
    mode,
    setMode,
    linkCopied,
    handleCopyLink,
    stamp,
    images,
    imageUrls,
    imageMenuEntries,
    handleOpenExternal,
    signedIn,
    animeLinkPending,
    animeDetailId,
    linkedAnimeId,
    handleOpenAniList,
    back,
    handleBack,
  };
}
