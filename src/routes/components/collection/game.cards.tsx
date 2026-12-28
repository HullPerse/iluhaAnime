import { Headphones, Images, Music2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createMatch } from "@hullperse/hp_utils/match";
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
import { formatDailyDate } from "@/lib/daily/format.utils";
import type { DailyClipProgress, DailyFramesView, DailyMode, DailyOpView } from "@/types/api/daily";
import type { TranslationKey } from "@/types/core/i18n";
import AudioModeArt from "@/routes/components/collection/audio.mode.art.cards";
import CharactersMode from "@/routes/components/collection/characters.mode.cards";
import GameCharacters from "@/routes/components/collection/game.characters.cards";
import GameChronology from "@/routes/components/collection/game.chronology.cards";
import FramesModeArt from "@/routes/components/collection/frames.mode.art.cards";
import GameAudio from "@/routes/components/collection/game.audio.cards";
import GameFrames from "@/routes/components/collection/game.frames.cards";
import GameOp from "@/routes/components/collection/game.op.cards";
import ModeCard from "@/routes/components/collection/mode.card.cards";
import OpModeArt from "@/routes/components/collection/op.mode.art.cards";
import { ChronologyMode } from "@/routes/components/collection/chronology.mode.cards";

const MODE_META: readonly {
  mode: DailyMode;
  titleKey: TranslationKey;
  descriptionKey: TranslationKey;
  Icon: typeof Images;
  Art: typeof FramesModeArt;
}[] = [
  {
    mode: "frames",
    titleKey: "collection.game.mode.frames",
    descriptionKey: "collection.game.mode.frames.description",
    Icon: Images,
    Art: FramesModeArt,
  },
  {
    mode: "op",
    titleKey: "collection.game.mode.op",
    descriptionKey: "collection.game.mode.op.description",
    Icon: Music2,
    Art: OpModeArt,
  },
  {
    mode: "audio",
    titleKey: "collection.game.mode.audio",
    descriptionKey: "collection.game.mode.audio.description",
    Icon: Headphones,
    Art: AudioModeArt,
  },
];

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

  const { getStart, prepareError } = useLogicPart1({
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
      <renderParts.part1
        t={t}
        day={day}
        data={data}
        getStart={getStart}
        setCharactersDay={setCharactersDay}
        setChronologyDay={setChronologyDay}
      />
      <renderParts.part2 prepareError={prepareError} />
    </div>
  );
}

export default GameCards;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  t,
  day,
  data,
  getStart,
  setCharactersDay,
  setChronologyDay,
}: {
  t: ReturnType<typeof useI18n>["t"];
  day: string;
  data: import("@/types/api/daily").DailyBootstrap;
  getStart: (mode: import("@/types/api/daily").DailyMode) => {
    onStart: () => void;
    onWarm?: (() => void) | undefined;
    starting: boolean;
    progress: import("@/types/api/daily").DailyClipProgress | null;
  };
  setCharactersDay: React.Dispatch<React.SetStateAction<string | null>>;
  setChronologyDay: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  return (
    <>
      <header className="daily-game-head">
        <div className="daily-game-meta">
          <span>{t("collection.game.date", { date: formatDailyDate(day) })}</span>
          <span>{t("collection.game.streak", { count: data.streak })}</span>
        </div>
      </header>
      <div className="daily-modes">
        {MODE_META.map((meta) => (
          <ModeCard
            key={meta.mode}
            meta={meta}
            view={data.modes.find((mode) => mode.mode === meta.mode)}
            onStart={() => getStart(meta.mode).onStart()}
            onWarm={() => getStart(meta.mode).onWarm?.()}
            starting={getStart(meta.mode).starting}
            progress={getStart(meta.mode).progress}
          />
        ))}
        <CharactersMode key={day} day={day} onStart={() => setCharactersDay(day)} />
        <ChronologyMode day={day} onStart={() => setChronologyDay(day)} />
      </div>
    </>
  );
}

function renderPart2({ prepareError }: { prepareError: Error | null }) {
  return (
    prepareError !== null && (
      <p className="daily-form-error" role="alert">
        {prepareError.message}
      </p>
    )
  );
}

function useLogicPart1({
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
  data,
  warmAudio,
  warmingAudio,
}: {
  setClipProgress: React.Dispatch<
    React.SetStateAction<
      Partial<
        Record<import("@/types/api/daily").DailyMode, import("@/types/api/daily").DailyClipProgress>
      >
    >
  >;
  prepare: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    import("@/types/api/daily").DailyFramesView,
    Error,
    import("@/types/api/daily").DailyMode,
    unknown
  >;
  dayRef: React.RefObject<string>;
  setFrames: React.Dispatch<
    React.SetStateAction<import("@/types/api/daily").DailyFramesView | null>
  >;
  prepareOp: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    import("@/types/api/daily").DailyOpView,
    Error,
    void,
    unknown
  >;
  setOp: React.Dispatch<React.SetStateAction<import("@/types/api/daily").DailyOpView | null>>;
  warmingOp: boolean;
  clipProgress: Partial<
    Record<import("@/types/api/daily").DailyMode, import("@/types/api/daily").DailyClipProgress>
  >;
  prepareAudio: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    import("@/types/api/daily").DailyOpView,
    Error,
    void,
    unknown
  >;
  setAudio: React.Dispatch<React.SetStateAction<import("@/types/api/daily").DailyOpView | null>>;
  warmedAudio: React.RefObject<boolean>;
  data: import("@/types/api/daily").DailyBootstrap | undefined;
  warmAudio: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutateFunction<
    import("@/types/api/daily").DailyOpView,
    Error,
    void,
    unknown
  >;
  warmingAudio: boolean;
}) {
  const clearClipProgress = (mode: DailyMode) => {
    setClipProgress((previous) => ({ ...previous, [mode]: undefined }));
  };

  const getStart = createMatch<DailyMode>().exhaustive<
    Record<
      DailyMode,
      {
        onStart: () => void;
        onWarm?: () => void;
        starting: boolean;
        progress: DailyClipProgress | null;
      }
    >
  >({
    frames: {
      onStart: () =>
        prepare.mutate("frames", {
          onSuccess: (view) => {
            if (view.day === dayRef.current) setFrames(view);
          },
        }),
      starting: prepare.isPending,
      progress: null,
    },
    op: {
      onStart: () => {
        clearClipProgress("op");
        prepareOp.mutate(undefined, {
          onSuccess: (view) => {
            if (view.day === dayRef.current) setOp(view);
          },
        });
      },
      starting: prepareOp.isPending,
      progress: prepareOp.isPending || warmingOp ? (clipProgress.op ?? null) : null,
    },
    audio: {
      onStart: () => {
        clearClipProgress("audio");
        prepareAudio.mutate(undefined, {
          onSuccess: (view) => {
            if (view.day === dayRef.current) setAudio(view);
          },
        });
      },
      onWarm: () => {
        if (warmedAudio.current) return;
        const view = data?.modes.find((mode) => mode.mode === "audio");

        if (!view || view.result !== null) return;
        warmedAudio.current = true;
        warmAudio();
      },
      starting: prepareAudio.isPending,
      progress: prepareAudio.isPending || warmingAudio ? (clipProgress.audio ?? null) : null,
    },
  });
  const prepareError = prepare.error ?? prepareOp.error ?? prepareAudio.error;

  return { getStart, prepareError };
}
