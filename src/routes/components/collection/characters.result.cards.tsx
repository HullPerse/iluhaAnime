import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { formatDailyDate } from "@/lib/daily/format.utils";
import CharactersModeArt from "@/routes/components/collection/characters.mode.art.cards";
import DailyHistoryJournal from "@/routes/components/collection/daily.history.cards";
import type { CharactersView } from "@/types/api/characters";
import { ResultPortrait } from "@/routes/components/collection/result.portrait.cards";

function CharactersResult({ view, onClose }: { view: CharactersView; onClose: () => void }) {
  const { t } = useI18n();
  const won = view.correct >= 6;

  return (
    <section className="daily-result" data-won={won}>
      <div className="daily-result-veil" aria-hidden />
      <div className="daily-result-stage">
        <div className="daily-result-poster daily-character-result-poster">
          <div className="daily-character-result-grid">
            {view.rounds.map((round, index) => (
              <ResultPortrait
                key={index}
                day={view.day}
                index={index}
                name={round.character.answer ?? t("collection.game.characters.portrait")}
              />
            ))}
            <span className="daily-character-result-tally" aria-hidden>
              <CharactersModeArt />
            </span>
          </div>
          <span className="daily-result-stamp">
            {t(won ? "collection.game.won" : "collection.game.lost")}
          </span>
        </div>

        <div className="daily-result-copy">
          <p className="daily-result-kicker">{t("collection.game.result")}</p>
          <h2 className="daily-result-title">{t("collection.game.mode.characters")}</h2>
          <p className="daily-result-facts">{formatDailyDate(view.day)}</p>
          <div className="daily-result-meta">
            <span className="daily-result-score">{view.correct} / 10</span>
          </div>
          <p>
            {t(
              view.rewardPackId
                ? "collection.game.characters.reward"
                : "collection.game.characters.noReward",
            )}
          </p>
          <div className="daily-result-actions">
            <Button onClick={onClose}>{t("collection.game.back")}</Button>
          </div>
        </div>
      </div>

      <DailyHistoryJournal day={view.day} mode="characters" />
    </section>
  );
}

export default CharactersResult;
