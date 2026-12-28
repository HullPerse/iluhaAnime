import { useCallback } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { ignore } from "@/lib/core/shared/promise.utils";
import type { PlaylistEntry } from "@/types/player/playback";
import type { TFunc } from "@/types/core/i18n";

export function PlaylistCardActions({
  entry,
  upDisabled,
  downDisabled,
  onMove,
  onRemove,
  t,
}: {
  entry: PlaylistEntry;
  upDisabled: boolean;
  downDisabled: boolean;
  onMove: (from: number, to: number) => Promise<void>;
  onRemove: (index: number) => Promise<void>;
  t: TFunc;
}) {
  const handleIgnore = useCallback<() => void>(
    () => ignore(onMove(entry.index, entry.index - 1)),
    [onMove, entry],
  );
  const handleClick = useCallback<() => void>(
    () => ignore(onMove(entry.index, entry.index + 1)),
    [onMove, entry],
  );
  const handleButtonClick = useCallback<() => void>(
    () => ignore(onRemove(entry.index)),
    [onRemove, entry],
  );

  return (
    <>
      <div className="flex shrink-0 flex-col gap-0.5" role="group">
        <Button
          size="icon"
          className="size-5"
          hint={t("player.media.playlist.move.up")}
          disabled={upDisabled}
          onClick={handleIgnore}
        >
          <ArrowUp className="size-3" />
        </Button>
        <Button
          size="icon"
          className="size-5"
          hint={t("player.media.playlist.move.down")}
          disabled={downDisabled}
          onClick={handleClick}
        >
          <ArrowDown className="size-3" />
        </Button>
      </div>
      <Button
        size="icon"
        className="size-5 shrink-0"
        hint={t("player.media.playlist.remove")}
        onClick={handleButtonClick}
      >
        <X className="size-3" />
      </Button>
    </>
  );
}
