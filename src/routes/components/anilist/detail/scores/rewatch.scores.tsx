import { RotateCw } from "lucide-react";

import type { FriendRewatchProps } from "@/types/anilist/friend/scores";

export function FriendRewatch({ repeat, t }: FriendRewatchProps) {
  const showRewatch = repeat != null && repeat > 0;

  if (!showRewatch) return <span className="size-6 shrink-0" />;

  return (
    <span
      title={t("anilist.details.friends.rewatch", {
        count: Number(repeat),
      })}
      className="windows95-border bg-primary relative flex size-6 shrink-0 items-center justify-center"
    >
      <RotateCw className="size-3" />
      <span className="bg-primary windows95-text absolute -top-2 -right-1 px-0.5 text-xs leading-none font-bold tabular-nums">
        {repeat}
      </span>
    </span>
  );
}
