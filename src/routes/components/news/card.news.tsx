import { useCallback, useMemo } from "react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import { excerptOf } from "@/lib/news/text.utils";
import { LOCAL_TIME_ZONE } from "@/lib/core/text/time.utils";
import type { NewsItem } from "@/types/news/news";

import StripNews from "@/routes/components/news/strip.news";

function CardNews({ item, onOpen }: { item: NewsItem; onOpen: (item: NewsItem) => void }) {
  const { t, locale } = useI18n();
  const stamp = useMemo<string>(
    () =>
      new Intl.DateTimeFormat(locale, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: LOCAL_TIME_ZONE,
      }).format(new Date(item.createdAt)),
    [item.createdAt, locale],
  );
  const excerpt = useMemo<string>(() => excerptOf(item.blocks, 240), [item.blocks]);

  const getCover = () => {
    const type = item.attachments.find((attachment) => attachment.kind);

    if (!type) return undefined;

    return type.previewUrl;
  };

  const cover = getCover();

  const handleOpen = useCallback<() => void>(() => onOpen(item), [onOpen, item]);
  const handleClick = useCallback<() => void>(() => onOpen(item), [onOpen, item]);
  const handleButtonClick = useCallback<() => void>(() => onOpen(item), [onOpen, item]);
  const handleStripNewsOpen = useCallback<() => void>(() => onOpen(item), [onOpen, item]);
  const handleT = useCallback<(count: number) => string>(
    (count) => t("news.more.attachments", { count }),
    [t],
  );

  return (
    <article className="windows95-border bg-field flex min-w-0 flex-col">
      {cover && (
        <Button
          variant="bare"
          size="none"
          className="border-muted aspect-video w-full cursor-pointer overflow-hidden border-b bg-black"
          aria-label={t("news.open")}
          onClick={handleOpen}
        >
          <ImageComponent src={cover} alt="" className="h-full w-full" />
        </Button>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-2">
        <Button
          variant="bare"
          size="none"
          className="windows95-text text-text line-clamp-2 cursor-pointer text-left text-xs leading-tight font-bold whitespace-normal hover:underline"
          title={item.title}
          onClick={handleClick}
        >
          {item.title}
        </Button>
        <div className="windows95-text text-hint">{stamp}</div>
        <Button
          variant="bare"
          size="none"
          className="windows95-text text-text line-clamp-4 cursor-pointer text-left leading-relaxed whitespace-normal hover:underline"
          onClick={handleButtonClick}
        >
          {excerpt}
        </Button>
        <div className="flex-1" />
        <StripNews
          attachments={item.attachments}
          onOpen={handleStripNewsOpen}
          moreLabel={handleT}
        />
      </div>
    </article>
  );
}

export default CardNews;
