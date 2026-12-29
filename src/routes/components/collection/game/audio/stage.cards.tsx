import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { AUDIO_SECONDS } from "@/config/cards/daily.config";
import type { useGameAudioState } from "@/hooks/daily/game/audio.hook";
import type { DailyOpView } from "@/types/api/daily";
import AudioBlank from "@/routes/components/collection/audio.blank.cards";
import AudioCover from "@/routes/components/collection/audio.cover.cards";
import DailyGuessField from "@/routes/components/collection/daily.guess.field.cards";
import { ClipPlayer } from "@/routes/components/collection/game.clip.cards";
import { FramePips, GuessHistory } from "@/routes/components/collection/game.frames.cards";

function GameAudioStage({
  state,
  initial,
  onClose,
}: {
  state: ReturnType<typeof useGameAudioState>;
  initial: DailyOpView;
  onClose: () => void;
}) {
  const {
    t,
    guess,
    skip,
    attempts,
    result,
    query,
    setQuery,
    selected,
    setSelected,
    history,
    viewStage,
    videoRef,
    clipUrl,
    remaining,
    shownStage,
    stageLabel,
    pending,
    handleLoadedMetadata,
    handlePlay,
    handleTimeUpdate,
    selectStage,
    submit,
    skipRound,
  } = state;

  return (
    <div className="daily-audio-layout">
      <section className="daily-stage">
        <ClipPlayer
          clipUrl={clipUrl}
          videoRef={videoRef}
          startFraction={initial.startFraction}
          timeLabel={t("collection.game.audio.length")}
          clipSeconds={AUDIO_SECONDS}
          cover={
            shownStage === 0 ? (
              <AudioBlank />
            ) : shownStage === 1 ? (
              <AudioCover videoRef={videoRef} />
            ) : null
          }
          badge={<span className="daily-audio-tag">{t(stageLabel)}</span>}
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={handleTimeUpdate}
          onPlay={handlePlay}
        />

        <div className="daily-stage-controls">
          <Button
            size="icon"
            variant="ghost"
            className="daily-play-back"
            hint={t("collection.game.back")}
            onClick={onClose}
          >
            <ArrowLeft className="size-3.5" />
          </Button>
          <FramePips
            attempts={attempts}
            result={null}
            total={initial.maxAttempts}
            selected={viewStage}
            onSelect={selectStage}
            openLabelKey="collection.game.audio.stage"
          />
          <span className="daily-round-label">
            {t("collection.game.roundOf", {
              round: Math.min(attempts + 1, initial.maxAttempts),
              total: initial.maxAttempts,
            })}
          </span>
          <p className="daily-remaining">
            {t("collection.game.guessesRemaining", { count: remaining })}
          </p>
          <Button
            type="button"
            className="daily-skip"
            onClick={skipRound}
            disabled={pending}
            aria-busy={skip.isPending || undefined}
          >
            {t("collection.game.skip")}
          </Button>
        </div>

        <form className="daily-answer-panel" onSubmit={submit}>
          <DailyGuessField
            enabled={result === null}
            pending={pending}
            query={query}
            selected={selected}
            onQueryChange={setQuery}
            onSelect={setSelected}
          />

          {guess.error !== null && (
            <p className="daily-form-error" role="alert">
              {guess.error.message}
            </p>
          )}
          {skip.error !== null && (
            <p className="daily-form-error" role="alert">
              {skip.error.message}
            </p>
          )}

          <div className="daily-answer-actions">
            <Button
              type="submit"
              className="daily-submit bg-secondary text-title-text"
              disabled={selected === null}
              loading={guess.isPending}
            >
              {t("collection.game.guess.submit")}
            </Button>
          </div>

          {history.length > 0 && (
            <section className="daily-answer-history">
              <h3 className="daily-answer-history-title">{t("collection.game.lastAttempts")}</h3>
              <GuessHistory history={history} />
            </section>
          )}
        </form>
      </section>
    </div>
  );
}

export default GameAudioStage;
