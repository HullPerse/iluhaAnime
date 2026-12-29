import { Button } from "@/components/ui/button.component";
import type { useGameAudioState } from "@/hooks/daily/game/audio.hook";
import type { DailyOpView } from "@/types/api/daily";
import { ClipPlayer } from "@/routes/components/collection/game.clip.cards";
import { Result } from "@/routes/components/collection/game.frames.cards";

function GameAudioResult({
  state,
  initial,
  day,
  onClose,
}: {
  state: ReturnType<typeof useGameAudioState>;
  initial: DailyOpView;
  day: string;
  onClose: () => void;
}) {
  const { t, result, showFullClip, resultClipUrl, videoRef, handleSetShowFullClip } = state;

  if (result === null) return null;

  return showFullClip ? (
    <section className="daily-reveal">
      <ClipPlayer
        key={resultClipUrl}
        clipUrl={resultClipUrl}
        videoRef={videoRef}
        startFraction={initial.startFraction}
        timeLabel={t("collection.game.op.full")}
        startAtZero
        showTimeline
        onLoadedMetadata={() => undefined}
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
  ) : (
    <Result
      result={result}
      frame={null}
      day={day}
      mode="audio"
      maxAttempts={initial.maxAttempts}
      onClose={onClose}
    />
  );
}

export default GameAudioResult;
