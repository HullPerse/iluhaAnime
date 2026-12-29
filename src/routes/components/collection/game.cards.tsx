import { useCallback, useEffect, useRef, useState } from "react";
import { TabLoader } from "@/components/shared/loader/tab.loader";
import { Button } from "@/components/ui/button.component";
import { useDailyGameDay } from "@/hooks/daily/day.hook";
import {
  useDailyGame,
  usePrepareDailyAudio,
  usePrepareDailyGame,
  usePrepareDailyOp,
  useWarmDailyAudio,
  useWarmDailyOp,
} from "@/hooks/daily/queries.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { useTauriEvent } from "@/hooks/tauri.event.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import type { DailyClipProgress, DailyFramesView, DailyMode, DailyOpView } from "@/types/api/daily";
import GameCharacters from "@/routes/components/collection/game.characters.cards";
import GameChronology from "@/routes/components/collection/game.chronology.cards";
import GameAudio from "@/routes/components/collection/game/audio.cards";
import GameFrames from "@/routes/components/collection/game.frames.cards";
import GameOp from "@/routes/components/collection/game/op.cards";
import { useGameStart } from "@/hooks/daily/game/start.hook";
import GameBoard from "@/routes/components/collection/game/board.cards";
import GameError from "@/routes/components/collection/game/error.cards";

function GameCards() {
  const { t } = useI18n();
  const day = useDailyGameDay();
  const game = useDailyGame(day);
  const prepare = usePrepareDailyGame(day);
  const prepareOp = usePrepareDailyOp(day);
  const prepareAudio = usePrepareDailyAudio(day);
  const { mutate: warmOp, isPending: warmingOp } = useWarmDailyOp(day);
  const { mutate: warmAudio, isPending: warmingAudio } = useWarmDailyAudio(day);
  const warmedOp = useRef<boolean>(false);
  const warmedAudio = useRef<boolean>(false);
  const [clipProgress, setClipProgress] = useState<Partial<Record<DailyMode, DailyClipProgress>>>(
    {},
  );
  const [frames, setFrames] = useState<DailyFramesView | null>(null);
  const [op, setOp] = useState<DailyOpView | null>(null);
  const [audio, setAudio] = useState<DailyOpView | null>(null);
  const [charactersDay, setCharactersDay] = useState<string | null>(null);
  const [chronologyDay, setChronologyDay] = useState<string | null>(null);
  const dayRef = useRef<string>(day);

  useEffect(() => {
    if (dayRef.current === day) return;
    dayRef.current = day;
    warmedOp.current = false;
    warmedAudio.current = false;
    setClipProgress({});
    setFrames(null);
    setOp(null);
    setAudio(null);
  }, [day]);

  useTauriEvent<DailyClipProgress>("daily-clip-progress", (event) => {
    const payload = event.payload;

    if (payload.day !== day || payload.total <= 0) return;
    setClipProgress((previous) => ({ ...previous, [payload.mode]: payload }));
  });

  useEffect(() => {
    const data = game.data;

    if (warmedOp.current || data === undefined || data.day !== day) return;
    const view = data.modes.find((mode) => mode.mode === "op");

    if (!view || view.result !== null) return;
    warmedOp.current = true;
    warmOp();
  }, [day, game.data, warmOp]);

  useEffect(() => {
    const data = game.data;

    if (warmedAudio.current || data === undefined || data.day !== day) return;
    const view = data.modes.find((mode) => mode.mode === "audio");

    if (!view || view.result !== null) return;
    warmedAudio.current = true;
    warmAudio();
  }, [day, game.data, warmAudio]);

  const { getStart, prepareError } = useGameStart({
    setClipProgress,
    prepare,
    dayRef,
    setFrames,
    prepareOp,
    setOp,
    warmingOp,
    clipProgress,
    prepareAudio,
    setAudio,
    warmedAudio,
    data: game.data,
    warmAudio,
    warmingAudio,
  });
  const handleClose = useCallback<() => void>(() => setChronologyDay(null), [setChronologyDay]);

  if (chronologyDay === day) {
    return (
      <div className="daily-game">
        <GameChronology key={day} day={day} onClose={handleClose} />
      </div>
    );
  }

  if (game.isError) {
    return (
      <div className="daily-game">
        <section className="daily-state-window">
          <p className="daily-form-error" role="alert">
            {t("collection.game.error")}
          </p>
          <Button onClick={() => ignore(game.refetch())}>{t("collection.retry")}</Button>
        </section>
      </div>
    );
  }

  const data = game.data;

  if (!data) {
    return (
      <div className="daily-game">
        <section className="daily-state-window">
          <TabLoader />
        </section>
      </div>
    );
  }

  if (frames !== null && frames.day === day) {
    return (
      <div className="daily-game">
        <GameFrames day={day} initial={frames} onClose={() => setFrames(null)} />
      </div>
    );
  }

  if (charactersDay === day) {
    return (
      <div className="daily-game">
        <GameCharacters key={day} day={day} onClose={() => setCharactersDay(null)} />
      </div>
    );
  }

  if (op !== null && op.day === day) {
    return (
      <div className="daily-game">
        <GameOp day={day} initial={op} onClose={() => setOp(null)} />
      </div>
    );
  }

  if (audio !== null && audio.day === day) {
    return (
      <div className="daily-game">
        <GameAudio day={day} initial={audio} onClose={() => setAudio(null)} />
      </div>
    );
  }

  return (
    <div className="daily-game">
      <GameBoard
        t={t}
        day={day}
        data={data}
        getStart={getStart}
        setCharactersDay={setCharactersDay}
        setChronologyDay={setChronologyDay}
      />
      <GameError prepareError={prepareError} />
    </div>
  );
}

export default GameCards;
