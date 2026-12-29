import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { NewsAttachment, NewsItem, NewsReaderMode } from "@/types/news/news";
import ContentNews from "@/routes/components/news/content.news";

function NewsHeader({
  cover,
  t,
  setMode,
  imageUrls,
  item,
  stamp,
  handleOpenExternal,
}: {
  cover: NewsAttachment | undefined;
  t: ReturnType<typeof useI18n>["t"];
  setMode: React.Dispatch<React.SetStateAction<NewsReaderMode>>;
  imageUrls: string[];
  item: NewsItem;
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

export default NewsHeader;
