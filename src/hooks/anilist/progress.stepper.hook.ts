import type { QueryClient } from "@tanstack/react-query";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { useMemo } from "react";

import { anilistApi } from "@/api/anilist.api";
import { useOptimisticSave } from "@/hooks/optimistic.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import {
  entryCacheKey,
  patchEntry,
  readEntryFromCache,
  readLiveFields,
  resolveSaveStatus,
  shortReason,
  STEPPER_MAX_WAIT_MS,
  STEPPER_SAVED_MS,
  STEPPER_SYNC_WAIT_MS,
} from "@/lib/anilist/progress.stepper.utils";
import { markOwnStatus } from "@/store/anilist.store";
import { anilistProgOverride } from "@/store/anilist.progress.store";
import { addNotification } from "@/store/notification.store";
import type { AniMedia, AniSavedEntry } from "@/types/anilist/anilist";
import type { EntryListInfo } from "@/types/anilist/entries";
import type {
  StepperChange,
  StepperFailure,
  StepperPhase,
  StepperState,
} from "@/types/anilist/progress.stepper";
import type { TFunc } from "@/types/core/i18n";
import type { OptimisticMutationOptions } from "@/types/core/optimistic";
import type { ScheduledTask } from "@/types/core/shared";
import { attempt } from "@hullperse/hp_utils/attempt";
import { OptimisticControllerPool } from "@hullperse/hp_utils/optimistic";
import type { OptimisticMutationCache } from "@hullperse/hp_utils/optimistic";
import { scheduleTask } from "@hullperse/hp_utils/shared";

const stepperPool = new OptimisticControllerPool<StepperState, StepperChange>();

function applyStepperSuccess({
  queryClient,
  mediaId,
  manga,
  saved,
  target,
  requested,
  nextStatus,
  liveStatus,
  statusInvalidateRef,
  mountedRef,
  savedTimer,
  clearSaved,
  setFailure,
  setPhase,
}: {
  queryClient: QueryClient;
  mediaId: number;
  manga: boolean;
  saved: AniSavedEntry | null | undefined;
  target: number;
  requested: number | null;
  nextStatus: string;
  liveStatus: string;
  statusInvalidateRef: RefObject<boolean>;
  mountedRef: RefObject<boolean>;
  savedTimer: RefObject<ScheduledTask | null>;
  clearSaved: () => void;
  setFailure: Dispatch<SetStateAction<StepperFailure | null>>;
  setPhase: Dispatch<SetStateAction<StepperPhase>>;
}): StepperState {
  ignore(queryClient.invalidateQueries({ queryKey: queryKeys.cardsShellScope() }));
  ignore(queryClient.invalidateQueries({ queryKey: queryKeys.cardsPacksScope() }));
  const confirmed = saved?.progress ?? target;
  const confirmedStatus = saved?.status ?? nextStatus;
  const returnedCustomLists = saved?.customLists ?? [];

  if (confirmedStatus !== liveStatus) statusInvalidateRef.current = true;
  markOwnStatus(mediaId, confirmedStatus);
  patchEntry(
    queryClient,
    mediaId,
    {
      progress: confirmed,
      list_status: confirmedStatus,
      ...(returnedCustomLists.length > 0 ? { custom_lists: returnedCustomLists } : {}),
    },
    manga,
  );
  if (requested === null) anilistProgOverride.clear(mediaId);
  if (mountedRef.current) {
    setFailure(null);
    setPhase("saved");
    clearSaved();
    savedTimer.current = scheduleTask("timeout", STEPPER_SAVED_MS, () => {
      if (mountedRef.current) setPhase("idle");
    });
  }

  return { progress: confirmed };
}

function reportStepperError({
  error,
  elapsedMs,
  mediaId,
  progress,
  requestedRef,
  mountedRef,
  maybeInvalidateStatus,
  setPhase,
  setFailure,
  t,
}: {
  error: unknown;
  elapsedMs: number;
  mediaId: number;
  progress: number;
  requestedRef: RefObject<number | null>;
  mountedRef: RefObject<boolean>;
  maybeInvalidateStatus: () => void;
  setPhase: Dispatch<SetStateAction<StepperPhase>>;
  setFailure: Dispatch<SetStateAction<StepperFailure | null>>;
  t: TFunc;
}): void {
  const reason = shortReason(error);
  const superseded = requestedRef.current !== null;

  if (mountedRef.current) {
    if (superseded) {
      setPhase("idle");
    } else {
      anilistProgOverride.clear(mediaId);
      maybeInvalidateStatus();
      setFailure({ target: progress, reason });
      setPhase("error");
    }
  } else if (!superseded) {
    anilistProgOverride.clear(mediaId);
    maybeInvalidateStatus();
  }
  console.warn("anilist.stepper.failed", {
    elapsedMs,
    mediaId,
    progress,
    error: reason,
  });
  addNotification(t("anilist.controls.save.error.detail", { error: reason }), "error");
}

export function useStepperSave({
  queryClient,
  mediaId,
  episodes,
  mediaType,
  manga,
  entryRef,
  requestedRef,
  statusInvalidateRef,
  mountedRef,
  savedTimer,
  clearSaved,
  maybeInvalidateStatus,
  setPhase,
  setFailure,
  t,
}: {
  queryClient: QueryClient;
  mediaId: number;
  episodes: number | null;
  mediaType: AniMedia["media_type"];
  manga: boolean;
  entryRef: RefObject<EntryListInfo>;
  requestedRef: RefObject<number | null>;
  statusInvalidateRef: RefObject<boolean>;
  mountedRef: RefObject<boolean>;
  savedTimer: RefObject<ScheduledTask | null>;
  clearSaved: () => void;
  maybeInvalidateStatus: () => void;
  setPhase: Dispatch<SetStateAction<StepperPhase>>;
  setFailure: Dispatch<SetStateAction<StepperFailure | null>>;
  t: TFunc;
}) {
  const options = useMemo<OptimisticMutationOptions<StepperState, StepperChange>>(() => {
    const cache: OptimisticMutationCache<StepperState> = {
      read: () => {
        const found = readEntryFromCache(queryClient, mediaId, manga);

        return { progress: found?.progress ?? entryRef.current.progress ?? 0 };
      },
      cancel: () => {
        const key = entryCacheKey(queryClient, manga);

        if (key) void queryClient.cancelQueries({ queryKey: key, exact: true });
      },
      write: (next) => patchEntry(queryClient, mediaId, { progress: next.progress }, manga),
      invalidate: () => maybeInvalidateStatus(),
    };

    return {
      queryKey: ["anilist-progress", mediaId, manga ? "MANGA" : "ANIME"],
      wait: STEPPER_SYNC_WAIT_MS,
      maxWait: STEPPER_MAX_WAIT_MS,
      isCurrent: () => true,
      key: () => String(mediaId),
      apply: (state, change) => ({ ...state, progress: change.progress }),
      shouldSend: (state, change) => {
        const live = readEntryFromCache(queryClient, mediaId, manga);
        const liveStatus = live?.list_status ?? entryRef.current.list_status;
        const nextStatus = resolveSaveStatus(change.progress, episodes, liveStatus);

        return state.progress !== change.progress || nextStatus !== liveStatus;
      },
      save: async (change) => {
        requestedRef.current = null;
        clearSaved();
        if (mountedRef.current) setPhase("syncing");
        const fallback = entryRef.current;
        const live = readLiveFields(
          queryClient,
          mediaId,
          { status: fallback.list_status, score: fallback.score, notes: fallback.notes },
          manga,
        );
        const nextStatus = resolveSaveStatus(change.progress, episodes, live.status);
        const startedAt = performance.now();
        const [saved, error] = await attempt(
          anilistApi.saveEntry({
            mediaId,
            mediaType: mediaType ?? undefined,
            status: nextStatus,
            progress: change.progress,
            score: live.score,
            notes: live.notes,
          }),
        );
        const elapsedMs = Math.round(performance.now() - startedAt);

        if (error) {
          reportStepperError({
            error,
            elapsedMs,
            mediaId,
            progress: change.progress,
            requestedRef,
            mountedRef,
            maybeInvalidateStatus,
            setPhase,
            setFailure,
            t,
          });

          throw error;
        }

        return applyStepperSuccess({
          queryClient,
          mediaId,
          manga,
          saved,
          target: change.progress,
          requested: requestedRef.current,
          nextStatus,
          liveStatus: live.status,
          statusInvalidateRef,
          mountedRef,
          savedTimer,
          clearSaved,
          setFailure,
          setPhase,
        });
      },
      cache,
    };
  }, [
    clearSaved,
    entryRef,
    episodes,
    manga,
    maybeInvalidateStatus,
    mediaId,
    mediaType,
    mountedRef,
    queryClient,
    requestedRef,
    savedTimer,
    setFailure,
    setPhase,
    statusInvalidateRef,
    t,
  ]);

  const { pendingKeys, change } = useOptimisticSave<StepperState, StepperChange>(
    options,
    stepperPool,
  );

  return { pending: pendingKeys.size > 0, change };
}
