import { Check, ExternalLink, Info, Link2, LoaderCircle } from "lucide-react";
import { TrailerEmbed } from "@/components/shared/lightbox/trailer.embed.media";
import { VkEmbed } from "@/components/shared/lightbox/vk.embed.media";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import type { NewsItem } from "@/types/news/news";
import AniListDetailModal from "@/routes/components/anilist/detail/modal.detail";
import NewsImageModal from "@/routes/components/news/image/modal.news";
import { useNewsReader } from "@/hooks/news/reader.hook";
import NewsHeader from "@/routes/components/news/reader/header.reader";
import NewsAttachments from "@/routes/components/news/reader/attachments.reader";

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
  } = useNewsReader({ item, page });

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
    return (
      <NewsImageModal
        mode={mode}
        setMode={setMode}
        onClose={onClose}
        back={back}
        t={t}
        imageMenuEntries={imageMenuEntries}
      />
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
      <NewsHeader
        cover={cover}
        t={t}
        setMode={setMode}
        imageUrls={imageUrls}
        item={item}
        stamp={stamp}
        handleOpenExternal={handleOpenExternal}
      />

      <NewsAttachments item={item} t={t} setMode={setMode} />
    </Modal>
  );
}

export default ReaderNews;
