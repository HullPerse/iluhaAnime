import { Calendar, Flame, UserStar, LogOut, GitBranch, Users } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import { formatMeanScore, parseScoreFormat } from "@/lib/anilist/anilist.score.utils";
import type { AniHeaderProps as Props } from "@/types/anilist/anilist.ui";

function AniListProfileHeader({
  user,
  loadingList,
  onStatsOpen,
  onBrowseOpen,
  onRecsOpen,
  onPrefetchOpen,
  onFriendsOpen,
  onLogout,
}: Props) {
  const { t } = useI18n();
  const meanScore = formatMeanScore(user.mean_score, parseScoreFormat(user.score_format));

  return (
    <div className="windows95-active-border bg-primary flex w-full flex-col p-1">
      <section className="flex flex-row items-center gap-2">
        <div className="bg-field relative h-10 w-10">
          <ImageComponent
            src={user.avatar ? user.avatar : "/images/user_avatar.ico"}
            alt=""
            className="windows95-active-border h-10 w-10"
          />

          <Button
            className="absolute top-0 right-0 h-10 w-10 opacity-0 hover:opacity-70"
            size="icon"
            variant="error"
            onClick={onLogout}
            hint={t("anilist.header.logout")}
          >
            <LogOut />
          </Button>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="windows95-text truncate font-bold" title={user.name.toUpperCase()}>
            {user.name.toUpperCase()}
          </span>
          <span className="windows95-text text-xs">
            {loadingList ? (
              "..."
            ) : (
              <>
                {t("anilist.header.anime.count", {
                  count: user.anime_count,
                  episodes: user.episodes_watched,
                })}
                {meanScore != null && (
                  <> - {t("anilist.header.mean.score", { score: meanScore })}</>
                )}
              </>
            )}
          </span>
        </div>
        <Button
          size="icon"
          className="ml-auto h-7 w-7 text-xs"
          onClick={onStatsOpen}
          hint={t("anilist.stats.title")}
        >
          <Calendar className="size-3" />
        </Button>
        <Button
          size="icon"
          className="h-7 w-7 text-xs"
          onClick={onBrowseOpen}
          hint={t("anilist.browse.open")}
        >
          <Flame className="size-3" />
        </Button>
        <Button
          size="icon"
          className="h-7 w-7 text-xs"
          onClick={onPrefetchOpen}
          hint={t("anilist.header.prefetch")}
        >
          <GitBranch className="size-3" />
        </Button>
        <Button
          size="icon"
          className="h-7 w-7 text-xs"
          onClick={onFriendsOpen}
          hint={t("anilist.friends.title")}
        >
          <Users className="size-3" />
        </Button>
        <Button
          size="default"
          className="h-7 text-xs"
          onClick={onRecsOpen}
          hint={t("anilist.recs.title")}
        >
          <UserStar className="size-3" />
        </Button>
      </section>
    </div>
  );
}

export default AniListProfileHeader;
