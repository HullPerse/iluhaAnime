import type { UseMutationResult, UseMutateFunction } from "@tanstack/react-query";
import { createMatch } from "@hullperse/hp_utils/match";
import type { DailyClipProgress, DailyFramesView, DailyMode, DailyOpView } from "@/types/api/daily";
import type { DailyBootstrap } from "@/types/api/daily";

export function useGameStart({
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
    React.SetStateAction<Partial<Record<DailyMode, DailyClipProgress>>>
  >;
  prepare: UseMutationResult<DailyFramesView, Error, DailyMode, unknown>;
  dayRef: React.RefObject<string>;
  setFrames: React.Dispatch<React.SetStateAction<DailyFramesView | null>>;
  prepareOp: UseMutationResult<DailyOpView, Error, void, unknown>;
  setOp: React.Dispatch<React.SetStateAction<DailyOpView | null>>;
  warmingOp: boolean;
  clipProgress: Partial<Record<DailyMode, DailyClipProgress>>;
  prepareAudio: UseMutationResult<DailyOpView, Error, void, unknown>;
  setAudio: React.Dispatch<React.SetStateAction<DailyOpView | null>>;
  warmedAudio: React.RefObject<boolean>;
  data: DailyBootstrap | undefined;
  warmAudio: UseMutateFunction<DailyOpView, Error, void, unknown>;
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
