import { useI18n } from "@/hooks/i18n.hook";
import { formatDailyDate } from "@/lib/daily/format.utils";
import type { DailyClipProgress, DailyMode } from "@/types/api/daily";
import CharactersMode from "@/routes/components/collection/characters.mode.cards";
import ModeCard from "@/routes/components/collection/mode.card.cards";
import { ChronologyMode } from "@/routes/components/collection/chronology.mode.cards";
import type { DailyBootstrap } from "@/types/api/daily";
import { Headphones, Images, Music2 } from "lucide-react";
import type { TranslationKey } from "@/types/core/i18n";
import AudioModeArt from "@/routes/components/collection/audio.mode.art.cards";
import FramesModeArt from "@/routes/components/collection/frames.mode.art.cards";
import OpModeArt from "@/routes/components/collection/op.mode.art.cards";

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

function GameBoard({
  t,
  day,
  data,
  getStart,
  setCharactersDay,
  setChronologyDay,
}: {
  t: ReturnType<typeof useI18n>["t"];
  day: string;
  data: DailyBootstrap;
  getStart: (mode: DailyMode) => {
    onStart: () => void;
    onWarm?: (() => void) | undefined;
    starting: boolean;
    progress: DailyClipProgress | null;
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

export default GameBoard;
