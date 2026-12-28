import { useCallback } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button.component";
import { TabLoader } from "@/components/shared/loader/tab.loader";
import { useDailyChronology } from "@/hooks/daily/queries.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import { ChronologyBoard } from "@/routes/components/collection/chronology.board.cards";

function GameChronology({ day, onClose }: { day: string; onClose: () => void }) {
  const { t } = useI18n();
  const game = useDailyChronology(day, true);

  const handleIgnore = useCallback<() => void>(() => ignore(game.refetch()), [game]);

  return (
    <section className="daily-play">
      <header className="daily-stage-controls">
        <Button
          size="icon"
          variant="ghost"
          className="daily-play-back"
          aria-label={t("collection.game.back")}
          onClick={onClose}
        >
          <ArrowLeft className="size-4" aria-hidden />
        </Button>
        <h2 className="daily-round-label">{t("collection.game.mode.chronology")}</h2>
      </header>
      {game.isPending && <TabLoader />}
      {game.isError && !game.data && (
        <div className="daily-state-window" role="alert">
          <p>{t("collection.game.error")}</p>
          <Button onClick={handleIgnore}>{t("collection.retry")}</Button>
        </div>
      )}
      {game.data && <ChronologyBoard day={day} view={game.data} />}
    </section>
  );
}

export default GameChronology;
