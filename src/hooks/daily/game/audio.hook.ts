import { convertFileSrc } from "@tauri-apps/api/core";
import { useCallback, useRef, useState } from "react";
import type { FormEvent } from "react";

import { AUDIO_SECONDS } from "@/config/cards/daily.config";
import { useGuessDailyAudio, useSkipDailyAudio } from "@/hooks/daily/queries.hook";
import { useDailyRewardNotice } from "@/hooks/daily/reward.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import { clipStart } from "@/lib/daily/clip.utils";
import { audioStage, canOpenAudioStage, shownAudioStage } from "@/lib/daily/stage.utils";
import type { DailyOpGuessView, DailyOpView, DailyResultView } from "@/types/api/daily";
import type { DailyGuessSuggestion, GuessHistoryItem } from "@/types/ui/daily";

function audioStart(duration: number, fraction: number): number {
  return Math.min(clipStart(duration, fraction), Math.max(0, duration - AUDIO_SECONDS));
}

export function useGameAudioState({ day, initial }: { day: string; initial: DailyOpView }) {
  const { t } = useI18n();
  const guess = useGuessDailyAudio(day);
  const skip = useSkipDailyAudio(day);
  const [attempts, setAttempts] = useState<number>(initial.attempts);
  const [result, setResult] = useState<DailyResultView | null>(initial.result);
  const [query, setQuery] = useState<string>("");
  const [selected, setSelected] = useState<DailyGuessSuggestion | null>(null);
  const [history, setHistory] = useState<GuessHistoryItem[]>([]);
  const [fullPath, setFullPath] = useState<string>(initial.fullPath);
  const [showFullClip, setShowFullClip] = useState<boolean>(false);
  const [viewStage, setViewStage] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const startRef = useRef<number>(0);
  const clipUrl = convertFileSrc(initial.clipPath);
  const resultClipUrl = convertFileSrc(fullPath.length > 0 ? fullPath : initial.clipPath);
  useDailyRewardNotice(result, t);

  const remaining = Math.max(0, initial.maxAttempts - attempts);
  const stage = audioStage(attempts, initial.maxAttempts);
  const shownStage = shownAudioStage(stage, viewStage);
  const stageLabel:
    | "collection.game.audio.only"
    | "collection.game.audio.mosaic"
    | "collection.game.audio.video" =
    shownStage === 0
      ? "collection.game.audio.only"
      : shownStage === 1
        ? "collection.game.audio.mosaic"
        : "collection.game.audio.video";
  const pending = guess.isPending || skip.isPending;

  const handleLoadedMetadata = (duration: number) => {
    startRef.current = audioStart(duration, initial.startFraction);
  };

  const handlePlay = () => {
    const video = videoRef.current;

    if (!video) return;

    const condition =
      video.currentTime < startRef.current - 0.05 ||
      video.currentTime >= startRef.current + AUDIO_SECONDS - 0.05;

    if (condition) {
      video.currentTime = startRef.current;
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;

    if (video && video.currentTime >= startRef.current + AUDIO_SECONDS) {
      video.pause();
    }
  };

  const applyView = (view: DailyOpGuessView) => {
    setAttempts(view.state.attempts);
    setFullPath(view.state.fullPath);
    setViewStage(null);

    if (view.state.result !== null) {
      setResult(view.state.result);
      setShowFullClip(true);
    }

    setQuery("");
    setSelected(null);
  };

  const selectStage = (slot: number) => {
    if (!canOpenAudioStage(slot, stage)) return;
    setViewStage(slot);
    const video = videoRef.current;

    if (!video) return;
    video.currentTime = startRef.current;
    ignore(video.play());
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();

    if (selected === null || pending) return;
    const guessed = selected;
    guess.mutate(
      {
        mediaId: guessed.id,
      },
      {
        onSuccess: (view) => {
          setHistory((previous) => [
            ...previous,
            { media: guessed, correct: view.correct, franchise: view.sameFranchise },
          ]);
          applyView(view);
        },
      },
    );
  };

  const skipRound = () => {
    if (pending || result !== null) return;
    skip.mutate(undefined, { onSuccess: applyView });
  };

  const handleSetShowFullClip = useCallback<() => void>(
    () => setShowFullClip(false),
    [setShowFullClip],
  );

  return {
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
    showFullClip,
    viewStage,
    videoRef,
    clipUrl,
    resultClipUrl,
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
    handleSetShowFullClip,
  };
}
