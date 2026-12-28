import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";
import ImageComponent from "@/components/ui/image.component";
import { Button } from "@/components/ui/button.component";
import { ACTIVITY_STATUS_ICONS, ACTIVITY_STATUS_LABELS } from "@/config/anilist/activity.config";
import { useI18n } from "@/hooks/i18n.hook";
import { formatActivityTime } from "@/lib/core/anilist/activity.utils";
import { toLocaleKey } from "@/lib/locale/key.utils";
import type { AniActivity } from "@/types/anilist/anilist";

import { ActivityLikeButton } from "@/routes/components/anilist/activity/like.activity";

export function FeedItem({
  a,
  onAnimeClick,
  score = null,
}: {
  a: AniActivity;
  onAnimeClick: (id: number) => void;
  score?: number | null;
}) {
  const { t, locale } = useI18n();
  const Icon = ACTIVITY_STATUS_ICONS[a.status ?? ""];
  const mediaId = a.media_id;
  const openMedia = () => {
    if (mediaId != null) onAnimeClick(mediaId);
  };

  if (a.activity_type !== "list" || !a.media_id) {
    return (
      <div className="windows95-active-border bg-primary flex flex-row items-start gap-2 px-1 py-1">
        {a.user_avatar ? (
          <ImageComponent
            src={a.user_avatar}
            alt="user_avatar"
            className="windows95-active-border h-7 w-7 shrink-0"
          />
        ) : (
          <div className="windows95-active-border bg-field flex h-7 w-7 shrink-0 items-center justify-center text-xs font-bold">
            {a.user_name[0] ?? "?"}
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="windows95-text text-xs">
            <span className="font-bold">{a.user_name}</span>{" "}
            <span className="text-hint">{t("anilist.activity.note")}</span> {a.text}
          </span>
          <span className="text-hint text-xs">{formatActivityTime(a.created_at, locale)}</span>
        </div>
        {a.user_name && <ActivityLikeButton activity={a} />}
      </div>
    );
  }

  return (
    <renderParts.part1
      a={a}
      openMedia={openMedia}
      Icon={Icon}
      t={t}
      score={score}
      locale={locale}
    />
  );
}

const renderParts = { part1: renderPart1 };

function renderPart1({
  a,
  openMedia,
  Icon,
  t,
  score,
  locale,
}: {
  a: import("@/types/anilist/anilist").AniActivity;
  openMedia: () => void;
  Icon: import("../../../../../node_modules/lucide-react/dist/lucide-react").LucideIcon;
  t: ReturnType<typeof useI18n>["t"];
  score: number | null | undefined;
  locale: "ru";
}) {
  return (
    <AniListMediaMenu
      media={{ id: a.media_id ?? 0, title: a.media_title ?? "" }}
      onOpen={openMedia}
    >
      <div className="windows95-active-border bg-primary flex flex-row items-center gap-2 px-1 py-1">
        {a.media_cover && (
          <ImageComponent
            src={a.media_cover}
            alt=""
            className="windows95-active-border h-16 w-11 shrink-0 object-cover hover:cursor-pointer"
            onClick={openMedia}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="windows95-text text-xs">
            {a.user_name && (
              <>
                <span className="font-bold">{a.user_name}</span>{" "}
              </>
            )}
            {Icon && <Icon className="inline size-2.5" aria-hidden />}{" "}
            {t(toLocaleKey(ACTIVITY_STATUS_LABELS[a.status ?? ""] ?? a.status ?? ""))}{" "}
          </span>
          <Button
            variant="bare"
            size="none"
            type="button"
            data-vim-target="activity-media"
            className="windows95-text line-clamp-2 text-left text-xs font-bold underline decoration-dotted hover:cursor-pointer"
            onClick={openMedia}
          >
            {a.media_title}
          </Button>
          <span className="text-hint windows95-font text-xs">
            {a.progress ? `${a.progress}` : ""}
            {score != null ? ` - ★ ${score}` : ""}
            {a.progress || score != null ? " - " : ""}
            {formatActivityTime(a.created_at, locale)}
          </span>
        </div>
        {a.user_name && <ActivityLikeButton activity={a} />}
      </div>
    </AniListMediaMenu>
  );
}
