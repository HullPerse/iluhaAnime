import { Button } from "@/components/ui/button.component";
import type { useI18n } from "@/hooks/i18n.hook";
import type { DailyOpView } from "@/types/api/daily";

import { ClipPlayer } from "@/routes/components/collection/game.clip.cards";

function GameOpFullClip({
  t,
  clipUrl,
  videoRef,
  initial,
  handleLoadedMetadata,
  handleSetShowFullClip,
}: {
  t: ReturnType<typeof useI18n>["t"];
  clipUrl: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  initial: DailyOpView;
  handleLoadedMetadata: (duration: number) => void;
  handleSetShowFullClip: () => void;
}) {
  return (
    <section className="daily-reveal">
      <ClipPlayer
        clipUrl={clipUrl}
        videoRef={videoRef}
        startFraction={initial.startFraction}
        timeLabel={t("collection.game.op.full")}
        overlay={`${initial.themeType} / ${t("collection.game.op.full")}`}
        autoPlay
        startAtZero
        showTimeline
        onLoadedMetadata={handleLoadedMetadata}
      />
      <div className="daily-reveal-actions">
        <Button
          className="daily-submit bg-secondary text-title-text"
          onClick={handleSetShowFullClip}
        >
          {t("collection.game.toResult")}
        </Button>
      </div>
    </section>
  );
}

export default GameOpFullClip;
