import Section from "@/components/shared/section.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { NewsItem, NewsReaderMode } from "@/types/news/news";
import MediaNews from "@/routes/components/news/media.news";

function NewsAttachments({
  item,
  t,
  setMode,
}: {
  item: NewsItem;
  t: ReturnType<typeof useI18n>["t"];
  setMode: React.Dispatch<React.SetStateAction<NewsReaderMode>>;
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

export default NewsAttachments;
