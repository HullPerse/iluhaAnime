import type { FriendScoresListProps } from "@/types/anilist/friend/scores";

import { FriendScoreRow } from "@/routes/components/anilist/detail/scores/row.scores";

export function FriendScoresList({ query, rows, t }: FriendScoresListProps) {
  return (
    !query.isLoading &&
    !query.isError && (
      <div className="flex flex-col gap-0.5">
        {rows.map((row) => (
          <FriendScoreRow key={row.id} row={row} t={t} />
        ))}
      </div>
    )
  );
}
