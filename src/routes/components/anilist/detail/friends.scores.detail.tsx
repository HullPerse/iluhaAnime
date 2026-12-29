import { useState } from "react";

import Section from "@/components/shared/section.component";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { loadFriendScores } from "@/lib/core/anilist/friends.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { anilistFriendsAtoms } from "@/store/anilist.store";
import type { FriendsScoresProps } from "@/types/anilist/friend/scores";
import { useCell } from "@hullperse/hp_utils/react";

import { FriendScoresList } from "@/routes/components/anilist/detail/scores/list.scores";
import { ScoresStatus } from "@/routes/components/anilist/detail/scores/status.scores";

export function FriendsScoresSection({ animeId }: FriendsScoresProps) {
  const { t } = useI18n();
  const friends = useCell(anilistFriendsAtoms.friends);
  const [expanded, setExpanded] = useState<boolean>(false);
  const base = friends.map((friend) => ({
    id: friend.id,
    name: friend.name,
    avatar: friend.avatar,
    score: null,
    scoreFormat: null,
    status: "",
    comment: null,
    repeat: null,
    progress: null,
    episodes: null,
  }));
  const key = base
    .map((friend) => friend.id)
    .sort((a, b) => a - b)
    .join(",");
  const query = useAppQuery("slow", {
    queryKey: [...queryKeys.friendScores(animeId, key), base],
    queryFn: () => loadFriendScores(animeId, base),
    enabled: expanded && base.length > 0,
    retry: false,
  });

  if (friends.length === 0) return null;
  const rows = query.data ?? [];

  return (
    <Section
      header={t("anilist.details.friends.scores")}
      className="bg-primary"
      expanded={expanded}
      onExpand={() => setExpanded((prev) => !prev)}
      files={rows.length > 0 ? rows.length : undefined}
    >
      <ScoresStatus query={query} t={t} />
      <FriendScoresList query={query} rows={rows} t={t} />
    </Section>
  );
}
