import ProgressBar from "@/components/shared/progress.component";
import type { FriendProgressProps } from "@/types/anilist/friend/scores";

export function FriendProgress({ progress, episodes, t }: FriendProgressProps) {
  const done = progress ?? 0;
  const showProgress = progress != null && episodes != null && episodes > 0;

  if (!showProgress) return <span className="w-28 shrink-0" />;

  return (
    <span
      title={t("anilist.details.friends.progress", { done, total: episodes })}
      className="flex w-28 shrink-0 items-center gap-1"
    >
      <ProgressBar value={done} max={episodes} className="h-3 min-w-0 flex-1" slots />
      <span className="text-hint shrink-0 text-xs tabular-nums">{`${done}/${episodes}`}</span>
    </span>
  );
}
