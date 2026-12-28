import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { useMemo, useRef } from "react";
import { withTimeout } from "@hullperse/hp_utils/result";
import { OptimisticControllerPool } from "@hullperse/hp_utils/optimistic";
import type { OptimisticMutationCache } from "@hullperse/hp_utils/optimistic";

import { dailyApi } from "@/api/daily.api";
import {
  CHRONOLOGY_DRAFT_MAX_WAIT_MS,
  CHRONOLOGY_DRAFT_WAIT_MS,
} from "@/config/cards/daily.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useOptimisticSave } from "@/hooks/optimistic.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { effectiveProxyUrl } from "@/lib/core/system/proxy.utils";
import { settingsAtoms } from "@/store/settings.store";
import type {
  ChronologyChange,
  DailyBootstrap,
  DailyChronologyView,
  DailyFramesView,
  DailyHistoryItem,
  DailyHistoryMode,
  DailyMode,
  DailyOpGuessView,
  DailyOpView,
  DailySearchEntry,
} from "@/types/api/daily";
import type { OptimisticMutationOptions } from "@/types/core/optimistic";

function dailyProxy(mode: DailyMode): string | null {
  const proxy =
    mode === "frames"
      ? settingsAtoms.dailyProxyUrl.get()
      : settingsAtoms.dailyOpeningProxyUrl.get();

  return effectiveProxyUrl(proxy, settingsAtoms.anilistProxyUrl.get());
}

const PREPARE_TIMEOUT_MS = 90_000;
const OP_PREPARE_TIMEOUT_MS = 260_000;
const REVEAL_TIMEOUT_MS = 160_000;

function invalidateDailyResult(
  queryClient: QueryClient,
  day: string,
  rewardPackId: string | null | undefined,
): void {
  queryClient.invalidateQueries({ queryKey: queryKeys.dailyGame(day) });
  queryClient.invalidateQueries({ queryKey: queryKeys.dailyHistory() });

  if (rewardPackId === null || rewardPackId === undefined) return;
  queryClient.invalidateQueries({ queryKey: queryKeys.cardsPacksScope() });
  queryClient.invalidateQueries({ queryKey: queryKeys.cardsShellScope() });
}

export function useDailyGame(day: string) {
  return useAppQuery<DailyBootstrap>("static", {
    queryKey: queryKeys.dailyGame(day),
    queryFn: () => dailyApi.bootstrap(day),
  });
}

export function useDailyChronology(day: string, enabled: boolean) {
  return useAppQuery("static", {
    queryKey: queryKeys.dailyChronology(day),
    queryFn: () => dailyApi.chronology(day),
    enabled,
    retry: false,
  });
}

export function useChronologyCovers(ids: number[]) {
  return useAppQuery("static", {
    queryKey: queryKeys.dailyChronologyCovers(ids),
    queryFn: () =>
      dailyApi.chronologyCovers(ids, effectiveProxyUrl(null, settingsAtoms.anilistProxyUrl.get())),
    enabled: ids.length > 0,
    gcTime: 60_000,
    retry: false,
  });
}

const chronologyPool = new OptimisticControllerPool<DailyChronologyView, ChronologyChange>();

function sameSlots(left: readonly (number | null)[], right: readonly (number | null)[]): boolean {
  if (left.length !== right.length) return false;

  return left.every((slot, index) => slot === right[index]);
}

export function useChronologyMoves(day: string) {
  const client = useQueryClient();
  const key = useMemo<ReturnType<typeof queryKeys.dailyChronology>>(
    () => queryKeys.dailyChronology(day),
    [day],
  );
  const submitKey = useMemo<readonly ["daily-chronology", string, "submit"]>(
    () => [...key, "submit"],
    [key],
  );
  const scope = { id: `daily-chronology:${day}` };
  const lockedRef = useRef<boolean>(false);
  const lastAttemptedRef = useRef<DailyChronologyView["slots"] | null>(null);
  const options = useMemo<OptimisticMutationOptions<DailyChronologyView, ChronologyChange>>(() => {
    const cache: OptimisticMutationCache<DailyChronologyView> = {
      read: () => client.getQueryData<DailyChronologyView>(key),
      cancel: () => {
        void client.cancelQueries({ queryKey: key, exact: true });
      },
      write: (view) => {
        client.setQueryData<DailyChronologyView>(key, view);
      },
      invalidate: () => {},
    };

    return {
      queryKey: key,
      wait: CHRONOLOGY_DRAFT_WAIT_MS,
      maxWait: CHRONOLOGY_DRAFT_MAX_WAIT_MS,
      isCurrent: () => {
        const view = client.getQueryData<DailyChronologyView>(key);

        return view !== undefined && view.result === null;
      },
      key: () => day,
      apply: (view, change) => ({ ...view, slots: change.slots }),
      shouldSend: (view, change) => !sameSlots(view.slots, change.slots),
      save: async (change) => {
        lastAttemptedRef.current = change.slots;
        const view = await dailyApi.chronology(day, change.slots);

        return view.result ? view : { ...view, slots: change.slots };
      },
      cache,
    };
  }, [client, day, key]);
  const { error, change, flush, waitForIdle } = useOptimisticSave<
    DailyChronologyView,
    ChronologyChange
  >(options, chronologyPool);
  const submit = useMutation({
    mutationKey: submitKey,
    scope,
    mutationFn: async (slots: DailyChronologyView["slots"]) => {
      lockedRef.current = true;
      flush();
      await waitForIdle();
      const current = client.getQueryData<DailyChronologyView>(key);

      if (current?.result) return current;

      return dailyApi.chronology(day, slots, true);
    },
    onSuccess: (view) => {
      lockedRef.current = false;
      lastAttemptedRef.current = null;
      client.setQueryData(key, view);
      invalidateDailyResult(client, day, view.result?.rewardPackId);
    },
    onError: () => {
      lockedRef.current = false;
    },
  });
  const submitting = useIsMutating({ mutationKey: submitKey }) > 0;
  const draftError = error !== null;

  function save(move?: (slots: DailyChronologyView["slots"]) => DailyChronologyView["slots"]) {
    const view = client.getQueryData<DailyChronologyView>(key);

    if (!view || view.result || lockedRef.current) return;

    if (move) {
      const slots = move(view.slots);

      if (slots === view.slots) return;
      lastAttemptedRef.current = slots;
      change({ slots });

      return;
    }

    const retry = lastAttemptedRef.current;

    if (!retry || sameSlots(retry, view.slots)) return;
    change({ slots: retry });
  }

  return { draftError, save, submit, submitting };
}

export function useDailySearchIndex() {
  return useAppQuery<DailySearchEntry[]>("static", {
    queryKey: queryKeys.dailySearchIndex(),
    queryFn: () => dailyApi.searchIndex(),
    retry: false,
  });
}

export function useDailyGameHistory(day: string, mode: DailyHistoryMode, enabled: boolean) {
  return useAppQuery<DailyHistoryItem[]>("slow", {
    queryKey: queryKeys.dailyHistoryFor(day, mode),
    queryFn: () => dailyApi.history(day, mode),
    enabled,
  });
}

export function usePrepareDailyGame(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (mode: DailyMode) => {
      const result = await withTimeout(
        dailyApi.prepare(day, mode, dailyProxy(mode)),
        PREPARE_TIMEOUT_MS,
        "preparing daily frames timed out",
      );

      if (!result.ok) throw result.error;

      return result.value;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyGame(day) });
    },
  });
}

export function useRevealDailyFrames(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<DailyFramesView> => {
      const result = await withTimeout(
        dailyApi.revealFrames(day, dailyProxy("frames")),
        REVEAL_TIMEOUT_MS,
        "revealing daily frames timed out",
      );

      if (!result.ok) throw result.error;

      return result.value;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyGame(day) });
    },
  });
}

export function useWarmDailyOp(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (): Promise<DailyOpView> => dailyApi.prepareOp(day, dailyProxy("op")),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyGame(day) });
    },
  });
}

export function useWarmDailyAudio(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (): Promise<DailyOpView> => dailyApi.prepareAudio(day, dailyProxy("audio")),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyGame(day) });
    },
  });
}

export function usePrepareDailyOp(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<DailyOpView> => {
      const result = await withTimeout(
        dailyApi.prepareOp(day, dailyProxy("op")),
        OP_PREPARE_TIMEOUT_MS,
        "preparing the daily opening timed out",
      );

      if (!result.ok) throw result.error;

      return result.value;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyGame(day) });
    },
  });
}

export function usePrepareDailyAudio(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<DailyOpView> => {
      const result = await withTimeout(
        dailyApi.prepareAudio(day, dailyProxy("audio")),
        OP_PREPARE_TIMEOUT_MS,
        "preparing the daily audio clip timed out",
      );

      if (!result.ok) throw result.error;

      return result.value;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyGame(day) });
    },
  });
}

export function useGuessDailyAudio(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (vars: { mediaId: number }): Promise<DailyOpGuessView> =>
      dailyApi.guessAudio(day, vars.mediaId, dailyProxy("audio")),
    onSuccess: (view) => {
      invalidateDailyResult(queryClient, day, view.state.result?.rewardPackId);
    },
  });
}

export function useSkipDailyAudio(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (): Promise<DailyOpGuessView> => dailyApi.skipAudio(day),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyGame(day) });
    },
  });
}

export function useGuessDailyOp(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (vars: { mediaId: number }): Promise<DailyOpGuessView> =>
      dailyApi.guessOp(day, vars.mediaId, dailyProxy("op")),
    onSuccess: (view) => {
      invalidateDailyResult(queryClient, day, view.state.result?.rewardPackId);
    },
  });
}

export function useSkipDailyOp(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (): Promise<DailyOpGuessView> => dailyApi.skipOp(day),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyGame(day) });
    },
  });
}

export function useGuessDailyGame(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (vars: { mode: DailyMode; mediaId: number }) =>
      dailyApi.guess(day, vars.mode, vars.mediaId, dailyProxy(vars.mode)),
    onSuccess: (view) => {
      invalidateDailyResult(queryClient, day, view.result?.rewardPackId);
    },
  });
}

export function useSkipDailyGame(day: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (mode: DailyMode) => dailyApi.skip(day, mode, dailyProxy(mode)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyGame(day) });
    },
  });
}
