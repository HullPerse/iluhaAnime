import { SkipForward } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import {
  SKIP_AUTO_HIDE_MS,
  SKIP_SEEK_BACK_LIMIT,
  findActiveChapter,
  resolveSkipTarget,
  skipLabel,
} from "@/lib/core/player/skip.utils";
import { useCell, useDerived } from "@hullperse/hp_utils/react";
import { playbackAtoms, playbackIsLive } from "@/store/player.store";
import type { MpvChapter } from "@/types/player/video.player";

function SkipButton({
  duration,
  chapters,
  hasNext,
  raised = false,
  onSkip,
  onFileNext,
}: {
  duration: number;
  chapters: MpvChapter[];
  hasNext: boolean;
  raised?: boolean;
  onSkip: (time: number, nextEpisode: boolean) => void;
  onFileNext: () => void;
}) {
  const { t } = useI18n();
  const timePos = useCell(playbackAtoms.timePos);
  const live = useDerived(playbackIsLive);

  const skip = resolveSkipTarget(chapters, timePos, duration, hasNext);
  const active = findActiveChapter(chapters, timePos, duration);
  const label = active ? skipLabel(active.chapter.title) : null;
  const key = active && label ? `${active.index}:${active.chapter.time}` : null;

  const [hidden, setHidden] = useState<boolean>(false);
  const prevTime = useRef<number>(timePos);

  useEffect(() => {
    if (key !== null) setHidden(false);
  }, [key]);

  useEffect(() => {
    if (!key || hidden) return;
    const task = scheduleTask("timeout", SKIP_AUTO_HIDE_MS, () => setHidden(true));

    return () => task.cancel();
  }, [key, hidden]);

  useEffect(() => {
    const delta = prevTime.current - timePos;
    prevTime.current = timePos;

    if (delta > SKIP_SEEK_BACK_LIMIT && key && hidden) setHidden(false);
  }, [timePos, key, hidden]);

  const condition = !active || !label || !skip || hidden || live;

  if (condition) return null;

  return (
    <div
      data-testid="skip-button"
      className={`absolute right-1 z-(--z-raised) ${raised ? "bottom-14" : "bottom-1"}`}
    >
      <Button
        className="flex h-auto items-center gap-1 px-3 py-1.5 text-sm"
        title={active.chapter.title}
        onClick={() => {
          onSkip(skip.target, skip.nextEpisode);

          if (skip.nextEpisode) onFileNext();
        }}
      >
        <SkipForward className="size-4" />
        {skip.nextEpisode ? t("player.media.skip.next.episode") : t("player.media.skip.chapter")}
      </Button>
    </div>
  );
}

export default SkipButton;
