import { Tooltip } from "@base-ui/react/tooltip";
import { MessageCircle } from "lucide-react";

import type { FriendCommentProps } from "@/types/anilist/friend/scores";

export function FriendComment({ name, comment, t }: FriendCommentProps) {
  if (!comment) return <span className="size-6 shrink-0" />;

  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        aria-label={t("anilist.details.friends.comment")}
        className="windows95-border bg-primary flex size-6 shrink-0 cursor-default items-center justify-center"
      >
        <MessageCircle className="size-3" />
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner
          className="z-(--z-dialog) outline-none"
          side="bottom"
          align="end"
          sideOffset={4}
          collisionPadding={12}
        >
          <Tooltip.Popup className="outline-none">
            <div className="windows95-border flex w-64 flex-col">
              <span className="bg-surface windows95-text truncate px-1 py-0.5 text-xs font-bold">
                {name}
              </span>
              <span className="bg-field windows95-active-border windows95-text px-1 py-0.5 text-xs whitespace-pre-wrap">
                {comment}
              </span>
            </div>
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
