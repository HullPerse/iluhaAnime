import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { Check, Minus, Plus, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import { mediaMenuMutationKey } from "@/hooks/anilist/media.menu.hook";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { EntryListInfo } from "@/types/anilist/entries";
import type { AniMedia } from "@/types/anilist/anilist";
import { Debouncer } from "@hullperse/hp_utils/debounce";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import type { ScheduledTask } from "@/types/core/shared";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt } from "@hullperse/hp_utils/attempt";
import { ignore } from "@/lib/core/shared/promise.utils";
import {
  patchEntry,
  readLiveFields,
  clampProgress,
  resolveSaveStatus,
  shortReason,
  STEPPER_SYNC_WAIT_MS,
  STEPPER_MAX_WAIT_MS,
  STEPPER_SAVED_MS,
} from "@/lib/anilist/progress.stepper.utils";
import type { StepperFailure, StepperPhase } from "@/types/anilist/progress.stepper";
import { markOwnStatus } from "@/store/anilist.store";
import { anilistProgOverride } from "@/store/anilist.progress.store";
import { addNotification } from "@/store/notification.store";

const handleStopPropagation: (event: ReactMouseEvent<HTMLSpanElement, MouseEvent>) => void = (
  event,
) => event.stopPropagation();
const handleKeyDown: (event: ReactKeyboardEvent<HTMLSpanElement>) => void = (event) =>
  event.stopPropagation();

export function ProgressStepper({
  media,
  entry,
  progress,
}: {
  media: Pick<AniMedia, "id" | "episodes" | "media_type">;
  entry: EntryListInfo;
  progress: number;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const menuPending = useIsMutating({ mutationKey: mediaMenuMutationKey(media.id) }) > 0;
  const [phase, setPhase] = useState<StepperPhase>("idle");
  const [failure, setFailure] = useState<StepperFailure | null>(null);
  const targetRef = useRef<number | null>(null);
  const inflightRef = useRef<boolean>(false);
  const statusInvalidateRef = useRef<boolean>(false);
  const confirmedRef = useRef<number>(entry.progress ?? 0);
  const entryRef = useRef<EntryListInfo>(entry);
  const savedTimer = useRef<ScheduledTask | null>(null);
  const taskBox = useMemo<{ current: (() => void) | undefined }>(
    () => ({ current: undefined }),
    [],
  );
  const debouncer = useMemo<Debouncer<[]>>(
    () =>
      new Debouncer<[]>(() => taskBox.current?.(), {
        wait: STEPPER_SYNC_WAIT_MS,
        maxWait: STEPPER_MAX_WAIT_MS,
      }),
    [taskBox],
  );
  const pending = useCell(debouncer.status).isPending;

  useEffect(() => {
    entryRef.current = entry;
  }, [entry]);

  useEffect(() => {
    if (targetRef.current === null && !inflightRef.current) {
      confirmedRef.current = entry.progress ?? 0;
    }
  }, [entry.progress]);

  useEffect(
    () => () => {
      debouncer.flush();
      savedTimer.current?.cancel();
      savedTimer.current = null;
    },
    [debouncer],
  );

  const clearSaved = useCallback<() => void>(() => {
    savedTimer.current?.cancel();
    savedTimer.current = null;
  }, []);

  const { optimisticStatus } = useLogicPart1({
    targetRef,
    inflightRef,
    setPhase,
    entryRef,
    queryClient,
    media,
    confirmedRef,
    statusInvalidateRef,
    setFailure,
    t,
    clearSaved,
    savedTimer,
    debouncer,
    taskBox,
  });

  const step = useCallback<(delta: 1 | -1) => void>(
    (delta: 1 | -1) => {
      if (queryClient.isMutating({ mutationKey: mediaMenuMutationKey(media.id) })) return;

      const base =
        targetRef.current ?? anilistProgOverride.get(media.id)?.progress ?? confirmedRef.current;
      const next = clampProgress(base + delta, media.episodes);

      if (next === base) return;
      targetRef.current = next;
      setFailure(null);
      clearSaved();
      setPhase((prev) => (prev === "error" || prev === "saved" ? "idle" : prev));
      anilistProgOverride.set(media.id, next, optimisticStatus(next));

      if (!inflightRef.current) debouncer.maybeExecute();
    },
    [
      queryClient,
      media,
      targetRef,
      confirmedRef,
      setFailure,
      clearSaved,
      setPhase,
      optimisticStatus,
      inflightRef,
      debouncer,
    ],
  );

  const retry = () => {
    if (queryClient.isMutating({ mutationKey: mediaMenuMutationKey(media.id) })) return;

    if (failure === null || inflightRef.current) return;

    if (targetRef.current !== null) return;
    const target = failure.target;
    targetRef.current = target;
    setFailure(null);
    setPhase("idle");
    anilistProgOverride.set(media.id, target, optimisticStatus(target));
    debouncer.maybeExecute();
  };

  const max = media.episodes;
  const atMin = progress <= 0;
  const atMax = max != null && progress >= max;

  const buttonClass =
    "h-3.5 w-3.5 shrink-0 focus-visible:visible invisible group-hover:visible group-focus-within:visible";
  const statusClass = "flex h-3.5 w-3.5 shrink-0 items-center justify-center";

  const handleStep = useCallback<() => void>(() => step(-1), [step]);
  const handleClick = useCallback<() => void>(() => step(1), [step]);

  return (
    <span
      role="presentation"
      className="flex items-center gap-0.5"
      onClick={handleStopPropagation}
      onKeyDown={handleKeyDown}
    >
      <renderParts.part1
        buttonClass={buttonClass}
        t={t}
        atMin={atMin}
        menuPending={menuPending}
        handleStep={handleStep}
        atMax={atMax}
        handleClick={handleClick}
        phase={phase}
        failure={failure}
        retry={retry}
      />
      <renderParts.part2 phase={phase} statusClass={statusClass} t={t} pending={pending} />
    </span>
  );
}

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  buttonClass,
  t,
  atMin,
  menuPending,
  handleStep,
  atMax,
  handleClick,
  phase,
  failure,
  retry,
}: {
  buttonClass: "h-3.5 w-3.5 shrink-0 focus-visible:visible invisible group-hover:visible group-focus-within:visible";
  t: ReturnType<typeof useI18n>["t"];
  atMin: boolean;
  menuPending: boolean;
  handleStep: () => void;
  atMax: boolean;
  handleClick: () => void;
  phase: import("@/types/anilist/progress.stepper").StepperPhase;
  failure: import("@/types/anilist/progress.stepper").StepperFailure | null;
  retry: () => void;
}) {
  return (
    <>
      <Button
        size="icon"
        className={buttonClass}
        hint={t("anilist.card.progress.minus")}
        disabled={atMin || menuPending}
        onClick={handleStep}
      >
        <Minus className="size-2.5" />
      </Button>
      <Button
        size="icon"
        className={buttonClass}
        hint={t("anilist.card.progress.plus")}
        disabled={atMax || menuPending}
        onClick={handleClick}
      >
        <Plus className="size-2.5" />
      </Button>
      {phase === "error" && failure !== null && (
        <Button
          size="icon"
          className="h-3.5 w-3.5 shrink-0"
          title={failure.reason}
          aria-label={t("anilist.details.retry")}
          disabled={menuPending}
          onClick={retry}
        >
          {" "}
          <RotateCcw className="size-2.5" />
        </Button>
      )}
    </>
  );
}

function renderPart2({
  phase,
  statusClass,
  t,
  pending,
}: {
  phase: import("@/types/anilist/progress.stepper").StepperPhase;
  statusClass: "flex h-3.5 w-3.5 shrink-0 items-center justify-center";
  t: ReturnType<typeof useI18n>["t"];
  pending: boolean;
}) {
  return (
    <>
      {phase === "saved" && (
        <span
          className={statusClass}
          title={t("anilist.card.progress.saved")}
          aria-label={t("anilist.card.progress.saved")}
        >
          <Check className="size-2.5" />
        </span>
      )}
      {phase !== "saved" && (pending || phase === "syncing") && (
        <span className={statusClass} aria-hidden="true">
          <SmallLoader size={2} />
        </span>
      )}
    </>
  );
}

function useLogicPart1({
  targetRef,
  inflightRef,
  setPhase,
  entryRef,
  queryClient,
  media,
  confirmedRef,
  statusInvalidateRef,
  setFailure,
  t,
  clearSaved,
  savedTimer,
  debouncer,
  taskBox,
}: {
  targetRef: React.RefObject<number | null>;
  inflightRef: React.RefObject<boolean>;
  setPhase: React.Dispatch<
    React.SetStateAction<import("@/types/anilist/progress.stepper").StepperPhase>
  >;
  entryRef: React.RefObject<import("@/types/anilist/entries").EntryListInfo>;
  queryClient: import("../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB")._;
  media: Pick<import("@/types/anilist/anilist").AniMedia, "episodes" | "id" | "media_type">;
  confirmedRef: React.RefObject<number>;
  statusInvalidateRef: React.RefObject<boolean>;
  setFailure: React.Dispatch<
    React.SetStateAction<import("@/types/anilist/progress.stepper").StepperFailure | null>
  >;
  t: ReturnType<typeof useI18n>["t"];
  clearSaved: () => void;
  savedTimer: React.RefObject<import("@/types/core/shared").ScheduledTask | null>;
  debouncer: import("D:/Projects/dev/iluhaAnime/packages/hputils/src/debounce/debounce").Debouncer<
    []
  >;
  taskBox: { current: (() => void) | undefined };
}) {
  const sendPending = useCallback<() => Promise<void>>(async () => {
    const target = targetRef.current;

    if (target === null || inflightRef.current) return;
    targetRef.current = null;
    inflightRef.current = true;
    setPhase("syncing");
    const fallback = entryRef.current;
    const live = readLiveFields(queryClient, media.id, {
      status: fallback.list_status,
      score: fallback.score,
      notes: fallback.notes,
    });
    const nextStatus = resolveSaveStatus(target, media.episodes, live.status);
    const startedAt = performance.now();
    const [saved, error] = await attempt(
      anilistApi.saveEntry({
        mediaId: media.id,
        mediaType: media.media_type ?? undefined,
        status: nextStatus,
        progress: target,
        score: live.score,
        notes: live.notes,
      }),
    );
    const elapsedMs = Math.round(performance.now() - startedAt);
    inflightRef.current = false;
    const superseded = targetRef.current !== null;

    if (error) {
      const reason = shortReason(error);

      if (superseded) {
        setPhase("idle");
      } else {
        patchEntry(queryClient, media.id, { progress: confirmedRef.current });
        anilistProgOverride.clear(media.id);

        if (statusInvalidateRef.current) {
          statusInvalidateRef.current = false;
          ignore(queryClient.invalidateQueries({ queryKey: queryKeys.anilistData() }));
        }

        setFailure({ target, reason });
        setPhase("error");
      }

      console.warn("anilist.stepper.failed", {
        elapsedMs,
        mediaId: media.id,
        progress: target,
        error: reason,
      });
      addNotification(t("anilist.controls.save.error.detail", { error: reason }), "error");
    } else {
      ignore(queryClient.invalidateQueries({ queryKey: queryKeys.cardsShellScope() }));
      ignore(queryClient.invalidateQueries({ queryKey: queryKeys.cardsPacksScope() }));
      const confirmed = saved?.progress ?? target;
      const confirmedStatus = saved?.status ?? nextStatus;
      confirmedRef.current = confirmed;
      const returnedCustomLists = saved?.customLists ?? [];

      if (confirmedStatus !== live.status) statusInvalidateRef.current = true;
      markOwnStatus(media.id, confirmedStatus);
      patchEntry(queryClient, media.id, {
        progress: confirmed,
        list_status: confirmedStatus,
        ...(returnedCustomLists.length > 0 ? { custom_lists: returnedCustomLists } : {}),
      });

      if (!superseded) {
        anilistProgOverride.clear(media.id);

        if (statusInvalidateRef.current) {
          statusInvalidateRef.current = false;
          ignore(queryClient.invalidateQueries({ queryKey: queryKeys.anilistData() }));
        }
      }

      setPhase("saved");
      clearSaved();
      savedTimer.current = scheduleTask("timeout", STEPPER_SAVED_MS, () => setPhase("idle"));
    }

    if (superseded) debouncer.maybeExecute();
  }, [
    debouncer,
    media.id,
    media.episodes,
    media.media_type,
    queryClient,
    t,
    clearSaved,
    targetRef,
    setFailure,
    confirmedRef,
    inflightRef,
    statusInvalidateRef,
    entryRef,
    savedTimer,
    setPhase,
  ]);

  useEffect(() => {
    taskBox.current = () => {
      ignore(sendPending());
    };
  });

  const optimisticStatus = useCallback<(target: number) => string | null>(
    (target: number): string | null => {
      const fallback = entryRef.current;
      const live = readLiveFields(queryClient, media.id, {
        status: fallback.list_status,
        score: fallback.score,
        notes: fallback.notes,
      });
      const status = resolveSaveStatus(target, media.episodes, live.status);

      return status === live.status ? null : status;
    },
    [entryRef, queryClient, media],
  );

  return { optimisticStatus };
}
