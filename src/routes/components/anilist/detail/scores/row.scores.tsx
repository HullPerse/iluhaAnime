import ImageComponent from "@/components/ui/image.component";
import { listStatusLabels } from "@/config/system/labels.config";
import { getStatusColor } from "@/lib/anilist/entries.utils";
import { toLocaleKey } from "@/lib/locale/key.utils";
import type { FriendScoreRowProps } from "@/types/anilist/friend/scores";

import { FriendScoreBadge } from "@/routes/components/anilist/detail/scores/badge.scores";
import { FriendComment } from "@/routes/components/anilist/detail/scores/comment.scores";
import { FriendProgress } from "@/routes/components/anilist/detail/scores/progress.scores";
import { FriendRewatch } from "@/routes/components/anilist/detail/scores/rewatch.scores";

export function FriendScoreRow({ row, t }: FriendScoreRowProps) {
  const label = t(toLocaleKey(listStatusLabels[row.status] ?? row.status));

  return (
    <div className="windows95-border bg-field flex min-w-0 items-center gap-1 p-0.5">
      <span
        role="img"
        aria-label={label}
        title={label}
        className="windows95-border shrink-0"
        style={{
          display: "inline-block",
          width: 10,
          height: 10,
          backgroundColor: getStatusColor(row.status),
        }}
      />
      <ImageComponent
        src={row.avatar || "/images/user_avatar.ico"}
        alt={row.name}
        className="windows95-active-border size-6 shrink-0"
      />
      <span className="windows95-text min-w-0 flex-1 truncate text-xs">{row.name}</span>
      <FriendProgress progress={row.progress} episodes={row.episodes} t={t} />
      <FriendScoreBadge score={row.score} scoreFormat={row.scoreFormat} label={label} t={t} />
      <FriendRewatch repeat={row.repeat} t={t} />
      <FriendComment name={row.name} comment={row.comment} t={t} />
    </div>
  );
}
