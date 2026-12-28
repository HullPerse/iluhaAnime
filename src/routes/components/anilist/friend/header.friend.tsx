import { StepBack } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { useI18n } from "@/hooks/i18n.hook";
import { formatMeanScore, parseScoreFormat } from "@/lib/anilist/anilist.score.utils";
import type { AniFriend, AniUserProfile } from "@/types/anilist/anilist";

function AniListFriendHeader({
  friend,
  profile,
  loadingList,
  onBack,
}: {
  friend: AniFriend;
  profile: AniUserProfile | null;
  loadingList: boolean;
  onBack: () => void;
}) {
  const { t } = useI18n();
  const name = profile?.name ?? friend.name;
  const avatar = profile?.avatar ?? friend.avatar;
  const meanScore = formatMeanScore(profile?.mean_score, parseScoreFormat(profile?.score_format));

  return (
    <div className="windows95-active-border bg-primary flex w-full flex-col p-1">
      <section className="flex flex-row items-center gap-2">
        <div className="bg-field relative h-10 w-10">
          <ImageComponent
            src={avatar || "/images/user_avatar.ico"}
            alt={name}
            className="windows95-active-border h-10 w-10"
          />

          <Button
            className="absolute top-0 right-0 h-10 w-10 opacity-0 hover:opacity-70"
            size="icon"
            variant="error"
            onClick={onBack}
            hint={t("anilist.friends.back")}
          >
            <StepBack />
          </Button>
        </div>
        <div className="flex flex-col">
          <span className="windows95-text font-bold">{name.toUpperCase()}</span>
          <span className="windows95-text text-xs">
            {loadingList ? (
              "..."
            ) : (
              <>
                {t("anilist.header.anime.count", {
                  count: profile?.anime_count ?? 0,
                  episodes: profile?.episodes_watched ?? 0,
                })}
                {meanScore != null && (
                  <> - {t("anilist.header.mean.score", { score: meanScore })}</>
                )}
              </>
            )}
          </span>
        </div>
      </section>
    </div>
  );
}

export default AniListFriendHeader;
