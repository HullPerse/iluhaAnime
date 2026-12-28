import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { Check, Minus, Plus, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { mediaMenuMutationKey } from "@/hooks/anilist/media.menu.hook";
import { useStepperSave } from "@/hooks/anilist/progress.stepper.hook";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import {
  clampProgress,
  readEntryFromCache,
  readLiveFields,
  resolveSaveStatus,
} from "@/lib/anilist/progress.stepper.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { anilistMangaMode } from "@/store/anilist.manga.store";
import { anilistProgOverride } from "@/store/anilist.progress.store";
import type { AniMedia } from "@/types/anilist/anilist";
import type { EntryListInfo } from "@/types/anilist/entries";
import type { StepperFailure, StepperPhase } from "@/types/anilist/progress.stepper";
import type { ScheduledTask } from "@/types/core/shared";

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
  const entryRef = useRef<EntryListInfo>(entry);
  const requestedRef = useRef<number | null>(null);
  const statusInvalidateRef = useRef<boolean>(false);
  const savedTimer = useRef<ScheduledTask | null>(null);
  const mountedRef = useRef<boolean>(true);
  const mediaId = media.id;
  const episodes = media.episodes;
  const mediaType = media.media_type;
  const manga = mediaType === "MANGA" || (mediaType == null && anilistMangaMode.get());
  const clearSaved = useCallback<() => void>(() => {
    savedTimer.current?.cancel();
    savedTimer.current = null;
  }, []);
  const maybeInvalidateStatus = useCallback<() => void>(() => {
    if (!statusInvalidateRef.current) return;
    statusInvalidateRef.current = false;
    ignore(queryClient.invalidateQueries({ queryKey: queryKeys.anilistData() }));
  }, [queryClient]);

  useEffect(() => {
    entryRef.current = entry;
  }, [entry]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      savedTimer.current?.cancel();
      savedTimer.current = null;
      anilistProgOverride.clear(mediaId);
    };
  }, [mediaId]);

  const { pending, change } = useStepperSave({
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
  });

  useEffect(() => {
    if (pending) return;
    if (failure !== null && phase === "error") return;
    if (anilistProgOverride.get(mediaId) !== null) anilistProgOverride.clear(mediaId);
    maybeInvalidateStatus();
  }, [failure, maybeInvalidateStatus, mediaId, pending, phase]);

  const optimisticStatus = useCallback<(target: number) => string | null>(
    (target: number): string | null => {
      const fallback = entryRef.current;
      const live = readLiveFields(
        queryClient,
        mediaId,
        { status: fallback.list_status, score: fallback.score, notes: fallback.notes },
        manga,
      );
      const status = resolveSaveStatus(target, episodes, live.status);

      return status === live.status ? null : status;
    },
    [entryRef, queryClient, mediaId, episodes, manga],
  );

  const step = useCallback<(delta: 1 | -1) => void>(
    (delta: 1 | -1) => {
      if (queryClient.isMutating({ mutationKey: mediaMenuMutationKey(mediaId) })) return;

      const base =
        anilistProgOverride.get(mediaId)?.progress ??
        readEntryFromCache(queryClient, mediaId, manga)?.progress ??
        entryRef.current.progress ??
        0;
      const next = clampProgress(base + delta, episodes);

      if (next === base) return;
      requestedRef.current = next;
      setFailure(null);
      clearSaved();
      setPhase((prev) => (prev === "error" || prev === "saved" ? "idle" : prev));
      anilistProgOverride.set(mediaId, next, optimisticStatus(next));
      change({ progress: next });
    },
    [change, clearSaved, episodes, manga, mediaId, optimisticStatus, queryClient],
  );

  const retry = () => {
    if (queryClient.isMutating({ mutationKey: mediaMenuMutationKey(mediaId) })) return;

    if (failure === null || pending) return;
    const target = failure.target;
    requestedRef.current = target;
    setFailure(null);
    setPhase("idle");
    anilistProgOverride.set(mediaId, target, optimisticStatus(target));
    change({ progress: target });
  };

  const max = episodes;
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
  phase: StepperPhase;
  failure: StepperFailure | null;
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
          hint={failure.reason}
          aria-label={t("anilist.details.retry")}
          disabled={menuPending}
          onClick={retry}
        >
          <RotateCcw className="size-2.5" aria-hidden />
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
  phase: StepperPhase;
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
