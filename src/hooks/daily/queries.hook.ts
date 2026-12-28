import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { withTimeout } from "@hullperse/hp_utils/result";

import { dailyApi } from "@/api/daily.api";
import { useAppQuery } from "@/hooks/app.query.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { effectiveProxyUrl } from "@/lib/core/system/proxy.utils";
import { settingsAtoms } from "@/store/settings.store";
import type {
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

export function useChronologyMoves(day: string) {
  const client = useQueryClient();
  const key = queryKeys.dailyChronology(day);
  const submitKey = [...key, "submit"];
  const scope = { id: `daily-chronology:${day}` };
  const draft = useMutation({
    scope,
    mutationFn: async (slots: DailyChronologyView["slots"]) => {
      const current = client.getQueryData<DailyChronologyView>(key);

      const condition =
        !current || current.result || slots.some((id, index) => id !== current.slots[index]);

      if (condition) {
        return null;
      }

      return dailyApi.chronology(day, slots);
    },
    onSuccess: (view) => {
      if (view?.result) client.setQueryData(key, view);
    },
  });
  const submit = useMutation({
    mutationKey: submitKey,
    scope,
    mutationFn: (slots: DailyChronologyView["slots"]) => dailyApi.chronology(day, slots, true),
    onSuccess: (view) => {
      client.setQueryData(key, view);
      invalidateDailyResult(client, day, view.result?.rewardPackId);
    },
  });
  const submitting = useIsMutating({ mutationKey: submitKey }) > 0;

  function save(move?: (slots: DailyChronologyView["slots"]) => DailyChronologyView["slots"]) {
    const view = client.getQueryData<DailyChronologyView>(key);

    if (!view || view.result) return;

    const slots = move ? move(view.slots) : view.slots;

    if (move && slots === view.slots) return;
    client.setQueryData(key, { ...view, slots });
    draft.mutate(slots);
  }

  return { draft, save, submit, submitting };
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
