import type { UseQueryResult } from "@tanstack/react-query";

import type { useI18n } from "@/hooks/i18n.hook";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import type { FriendScore } from "@/types/anilist/ui";

export interface FriendsScoresProps {
  animeId: number;
}

export interface ScoresStatusProps {
  query: UseQueryResult<FriendScore[], Error>;
  t: ReturnType<typeof useI18n>["t"];
}

export interface FriendScoresListProps {
  query: UseQueryResult<FriendScore[], Error>;
  rows: FriendScore[];
  t: ReturnType<typeof useI18n>["t"];
}

export interface FriendScoreRowProps {
  row: FriendScore;
  t: ReturnType<typeof useI18n>["t"];
}

export interface FriendProgressProps {
  progress: number | null;
  episodes: number | null;
  t: ReturnType<typeof useI18n>["t"];
}

export interface FriendScoreBadgeProps {
  score: number | null;
  scoreFormat: AnilistScoreFormat | null;
  label: string;
  t: ReturnType<typeof useI18n>["t"];
}

export interface FriendRewatchProps {
  repeat: number | null;
  t: ReturnType<typeof useI18n>["t"];
}

export interface FriendCommentProps {
  name: string;
  comment: string | null;
  t: ReturnType<typeof useI18n>["t"];
}
