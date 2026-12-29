import { Star } from "lucide-react";

import { formatScore, parseScoreFormat } from "@/lib/anilist/anilist.score.utils";
import type { FriendScoreBadgeProps } from "@/types/anilist/friend/scores";

import { FriendScoreIcon } from "@/routes/components/anilist/detail/friends.scores/score.icon.friends.scores";

export function FriendScoreBadge({ score, scoreFormat, label, t }: FriendScoreBadgeProps) {
  const scored = score != null && score !== 0;
  const format = parseScoreFormat(scoreFormat);
  const display = scored ? formatScore(score, format) : "-";
  const title = scored ? `${t("anilist.friends.score")}: ${display}` : label;

  return (
    <span
      title={title}
      aria-label={title}
      className="windows95-border bg-secondary text-primary relative flex h-6 w-16 flex-row items-center justify-between px-1 text-xs font-bold"
    >
      {format === "POINT_3" && scored ? (
        <FriendScoreIcon score={score} />
      ) : (
        <>
          {format !== "POINT_3" && <Star className="size-3 fill-yellow-400 text-yellow-600" />}
          {display}
        </>
      )}
    </span>
  );
}
