import type { BaseUIEvent } from "@base-ui/react/types";
import type { MouseEvent as ReactMouseEvent } from "react";
import { useCallback } from "react";
import { cn } from "cn";
import { Heart } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { useToggleActivityLike } from "@/hooks/anilist/activity.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import type { AniActivity } from "@/types/anilist/anilist";

export function ActivityLikeButton({ activity }: { activity: AniActivity }) {
  const toggleLike = useToggleActivityLike();

  const handleClick = useCallback<
    (event: BaseUIEvent<ReactMouseEvent<HTMLButtonElement, MouseEvent>>) => void
  >(
    (event) => {
      event.stopPropagation();
      ignore(toggleLike(activity));
    },
    [toggleLike, activity],
  );

  return (
    <Button
      size="icon"
      variant="ghost"
      className={cn("size-5 shrink-0", activity.is_liked && "text-destructive")}
      hint={activity.is_liked ? "Unlike" : "Like"}
      aria-pressed={activity.is_liked}
      onClick={handleClick}
    >
      <Heart className={cn("size-3", activity.is_liked && "fill-current")} />
      {activity.like_count > 0 && (
        <span className="windows95-font text-xs tabular-nums">{activity.like_count}</span>
      )}
    </Button>
  );
}
