import type { DailyOpView } from "@/types/api/daily";
import { useGameAudioState } from "@/hooks/daily/game/audio.hook";
import GameAudioResult from "@/routes/components/collection/game/audio/result.cards";
import GameAudioStage from "@/routes/components/collection/game/audio/stage.cards";

function GameAudio({
  day,
  initial,
  onClose,
}: {
  day: string;
  initial: DailyOpView;
  onClose: () => void;
}) {
  const state = useGameAudioState({ day, initial });

  return (
    <div className="daily-play">
      {state.result !== null ? (
        <GameAudioResult state={state} initial={initial} day={day} onClose={onClose} />
      ) : (
        <GameAudioStage state={state} initial={initial} onClose={onClose} />
      )}
    </div>
  );
}

export default GameAudio;
