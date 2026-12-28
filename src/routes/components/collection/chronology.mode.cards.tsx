import { CalendarRange } from "lucide-react";
import { useDailyChronology } from "@/hooks/daily/queries.hook";
import ChronologyModeArt from "@/routes/components/collection/chronology.mode.art.cards";
import ModeCard from "@/routes/components/collection/mode.card.cards";

export function ChronologyMode({ day, onStart }: { day: string; onStart: () => void }) {
  const { data } = useDailyChronology(day, true);

  return (
    <ModeCard
      meta={{
        titleKey: "collection.game.mode.chronology",
        descriptionKey: "collection.game.chronology.instructions",
        Art: ChronologyModeArt,
        Icon: CalendarRange,
      }}
      view={undefined}
      onStart={onStart}
      won={data?.result ? data.result.correct === data.cards.length : undefined}
      startLabel={
        data?.result
          ? "collection.game.result"
          : data?.slots.some((slot) => slot !== null)
            ? "collection.game.continue"
            : undefined
      }
    />
  );
}
