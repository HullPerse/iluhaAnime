import { Heart } from "lucide-react";
import { useId } from "react";

import type { LibraryCopy, MangaStatus } from "@/api/manga.api";
import { useI18n } from "@/hooks/i18n.hook";
import { mangaSourceStatus } from "@/lib/manga/publication.utils";
import { mangaStatusColor } from "@/lib/manga/statusColor.utils";
import { Button } from "@/components/ui/button.component";
import { MangaCardFoot } from "@/routes/components/manga/card/foot.card";
import { MangaCover } from "@/routes/components/manga/cover.manga";

export const MANGA_STATUS_CHIP_CLASS = "windows95-border inline-block size-2.5 shrink-0";

function NovelBadge({ visible }: { visible?: boolean | undefined }) {
  const { t } = useI18n();

  return visible ? (
    <span className="windows95-small-border bg-field text-text absolute bottom-1 left-1 px-1 text-xs">
      {t("manga.novel.label")}
    </span>
  ) : null;
}

export function MangaCard({
  title,
  cover,
  novel,
  mosaic,
  entry,
  status,
  publicationStatus,
  chapters,
  showUnread = false,
  showFavourite = false,
  onOpen,
}: {
  title: string;
  cover: string | null;
  novel?: boolean;
  mosaic?: boolean;
  entry?: LibraryCopy;
  status?: MangaStatus;
  publicationStatus?: string | null;
  chapters?: number | null;
  showUnread?: boolean;
  showFavourite?: boolean;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const publication = mangaSourceStatus(publicationStatus, t);
  const statusId = useId();
  const unreadId = useId();
  const favouriteId = useId();
  const completed = entry?.status === "completed";
  const unread = showUnread && !completed ? (entry?.unread ?? 0) : 0;
  const unreadLabel = unread > 0 ? t("manga.library.unread", { count: unread }) : undefined;
  const favourite = showFavourite && entry?.favourite;
  const description = [status && statusId, unreadLabel && unreadId, favourite && favouriteId]
    .filter(Boolean)
    .join(" ");

  return (
    <article className="cards-shelf-window">
      <Button
        variant="bare"
        size="none"
        hint={title}
        aria-describedby={description}
        onClick={onOpen}
        className="flex min-h-0 flex-1 cursor-pointer flex-col text-start hover:brightness-110 focus-visible:z-(--z-panel) focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <span className="cards-shelf-bar w-full gap-1">
          {status && (
            <span
              aria-hidden
              className={MANGA_STATUS_CHIP_CLASS}
              title={status.label}
              style={{ backgroundColor: mangaStatusColor(status.color) }}
            />
          )}
          <span className="flex-1">{title}</span>
          {favourite && (
            <span
              className="ml-auto flex shrink-0 items-center"
              title={t("manga.library.isFavourite")}
              aria-hidden
            >
              <Heart className="size-2.5 fill-red-500 text-white" />
            </span>
          )}
        </span>
        <span className="cards-shelf-art w-full">
          <MangaCover src={cover} novel={novel} mosaic={mosaic} className="aspect-auto h-full" />
          <NovelBadge visible={novel} />
          {unreadLabel && (
            <span
              aria-hidden
              className="windows95-small-border bg-secondary text-title-text absolute top-1 right-1 px-1.5 py-0.5 text-xs leading-none font-bold tabular-nums"
              title={unreadLabel}
            >
              {unread}
            </span>
          )}
        </span>
      </Button>
      {status && (
        <span id={statusId} className="sr-only">
          {status.label}
        </span>
      )}
      {unreadLabel && (
        <span id={unreadId} className="sr-only">
          {unreadLabel}
        </span>
      )}
      {favourite && (
        <span id={favouriteId} className="sr-only">
          {t("manga.library.isFavourite")}
        </span>
      )}
      <MangaCardFoot
        entry={entry}
        completed={completed}
        publication={publication}
        chapters={chapters}
      />
    </article>
  );
}
