import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { formatProgressLog } from "@/lib/core/system/prefetch.utils";
import { deleteAppCache, readAppCache, writeAppCache } from "@/lib/core/system/cache.utils";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { addNotification } from "@/store/notification.store";
import type { PrefetchProgData, PrefetchSummary } from "@/types/anilist/anilist";
import type { PrefetchSnapshot } from "@/types/anilist/anilist.ui";
import type { AniPrefetchProps as Props } from "@/types/anilist/anilist.ui";

import { CacheSummary } from "@/routes/components/anilist/prefetch/cache.prefetch";
import { RunningSummary } from "@/routes/components/anilist/prefetch/running.prefetch";

const renderParts = { part1: renderPart1 };
function PrefetchRelationModal({ animeIds, onClose }: Props) {
  const { t } = useI18n();
  const [running, setRunning] = useState<boolean>(false);
  const [finished, setFinished] = useState<PrefetchSummary | null>(null);
  const [progress, setProgress] = useState<PrefetchProgData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [stored, setStored] = useState<PrefetchSnapshot | null>(null);
  const [backgrounded, setBackgrounded] = useState<boolean>(false);
  const logRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef<boolean>(true);
  const lastWriteRef = useRef<number>(0);
  const unlistenRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    mountedRef.current = true;
    readAppCache<PrefetchSnapshot>("anilist", "prefetch")
      .then((record) => {
        if (mountedRef.current && record?.payload) setStored(record.payload);

        return null;
      })
      .catch((error: unknown) =>
        reportBackgroundError("srcroutescomponentsanilistprefetchmodal.prefetch", error),
      );

    return () => {
      mountedRef.current = false;
      unlistenRef.current?.();
      unlistenRef.current = null;
    };
  }, []);
  const persistSnapshot = (ids: number[], payload: PrefetchProgData) => {
    const now = Date.now();

    if (now - lastWriteRef.current < 2000) return;
    lastWriteRef.current = now;
    writeAppCache("anilist", "prefetch", {
      ids,
      done: payload.done,
      total: payload.total,
    } satisfies PrefetchSnapshot).catch((error) =>
      reportBackgroundError("prefetch.persist", error),
    );
  };

  const { start, cancel } = useLogicPart1({
    animeIds,
    running,
    setRunning,
    setBackgrounded,
    setFinished,
    setError,
    setProgress,
    setLog,
    setStored,
    mountedRef,
    t,
    persistSnapshot,
    unlistenRef,
  });

  return (
    <renderParts.part1
      t={t}
      onClose={onClose}
      backgrounded={backgrounded}
      running={running}
      progress={progress}
      finished={finished}
      error={error}
      start={start}
      stored={stored}
      log={log}
      cancel={cancel}
      logRef={logRef}
    />
  );
}

export default PrefetchRelationModal;

function useLogicPart1({
  animeIds,
  running,
  setRunning,
  setBackgrounded,
  setFinished,
  setError,
  setProgress,
  setLog,
  setStored,
  mountedRef,
  t,
  persistSnapshot,
  unlistenRef,
}: {
  animeIds: number[];
  running: boolean;
  setRunning: React.Dispatch<React.SetStateAction<boolean>>;
  setBackgrounded: React.Dispatch<React.SetStateAction<boolean>>;
  setFinished: React.Dispatch<
    React.SetStateAction<import("@/types/anilist/anilist").PrefetchSummary | null>
  >;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  setProgress: React.Dispatch<
    React.SetStateAction<import("@/types/anilist/anilist").PrefetchProgData | null>
  >;
  setLog: React.Dispatch<React.SetStateAction<string[]>>;
  setStored: React.Dispatch<
    React.SetStateAction<import("@/types/anilist/anilist.ui").PrefetchSnapshot | null>
  >;
  mountedRef: React.RefObject<boolean>;
  t: ReturnType<typeof useI18n>["t"];
  persistSnapshot: (
    ids: number[],
    payload: import("@/types/anilist/anilist").PrefetchProgData,
  ) => void;
  unlistenRef: React.RefObject<(() => void) | null>;
}) {
  const start = async (ids: number[] = animeIds) => {
    if (running) return;
    const seeds = [...new Set(ids)];
    setRunning(true);
    setBackgrounded(false);
    setFinished(null);
    setError(null);
    setProgress(null);
    setLog([]);
    setStored(null);
    const unlistenPromise = listen<PrefetchProgData>("anilist-prefetch-progress", (event) => {
      if (!mountedRef.current) return;
      setProgress(event.payload);
      setLog((previous) => [
        ...previous,
        ...formatProgressLog(event.payload.items, t("anilist.prefetch.no.relations")),
      ]);
      persistSnapshot(seeds, event.payload);

      if (event.payload.total > 0 && event.payload.done >= event.payload.total) {
        deleteAppCache("anilist", "prefetch").catch((error) =>
          reportBackgroundError("prefetch.cleanup", error),
        );
        setStored(null);
        setRunning(false);
        unlistenRef.current?.();
        unlistenRef.current = null;
      }
    });
    unlistenPromise
      .then((unlisten) => {
        if (mountedRef.current) unlistenRef.current = unlisten;
        else unlisten();

        return null;
      })
      .catch((error: unknown) =>
        reportBackgroundError("srcroutescomponentsanilistprefetchmodal.prefetch", error),
      );
    let keepListening = false;
    const [result, prefetchError] = await attempt(anilistApi.prefetchRelations(seeds));

    if (prefetchError) {
      if (mountedRef.current) {
        if (prefetchError.message.includes("already running")) {
          keepListening = true;
          setBackgrounded(true);
        } else {
          setError(prefetchError.message);
        }
      }
    } else if (mountedRef.current) {
      setFinished(result);
      setStored(null);
      deleteAppCache("anilist", "prefetch").catch((error) =>
        reportBackgroundError("prefetch.cleanup", error),
      );
      anilistApi
        .syncFranchiseToIndex()
        .catch((error) => reportBackgroundError("franchise.sync", error));
    }

    if (!keepListening) {
      const [unlisten] = await attempt(unlistenPromise);
      unlisten?.();
    }

    if (mountedRef.current && !keepListening) setRunning(false);
  };

  const cancel = async () => {
    const [, error] = await attempt(anilistApi.cancelPrefetch());

    if (error) addNotification(t("anilist.prefetch.cancel.failed"), "error", error.message);
  };

  return { start, cancel };
}

function renderPart1({
  t,
  onClose,
  backgrounded,
  running,
  progress,
  finished,
  error,
  start,
  stored,
  log,
  cancel,
  logRef,
}: {
  t: ReturnType<typeof useI18n>["t"];
  onClose: () => void;
  backgrounded: boolean;
  running: boolean;
  progress: import("@/types/anilist/anilist").PrefetchProgData | null;
  finished: import("@/types/anilist/anilist").PrefetchSummary | null;
  error: string | null;
  start: (ids?: number[]) => Promise<void>;
  stored: import("@/types/anilist/anilist.ui").PrefetchSnapshot | null;
  log: string[];
  cancel: () => Promise<void>;
  logRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <Modal header={t("anilist.prefetch.title")} onClose={onClose}>
      <div className="flex w-full max-w-full flex-col gap-2">
        <p className="windows95-text text-hint text-xs">{t("anilist.prefetch.background.hint")}</p>
        {backgrounded && running && (
          <p className="windows95-text text-xs font-bold">{t("anilist.prefetch.background")}</p>
        )}
        <CacheSummary progress={progress} finished={finished} t={t} />
        {!running && !finished && !error && (
          <Button onClick={() => start()} className="w-full">
            {t("anilist.prefetch.start")}
          </Button>
        )}
        {!running && !finished && !error && stored && (
          <Button onClick={() => start(stored.ids)} className="w-full" variant="outline">
            {t("anilist.prefetch.continue", { done: stored.done, total: stored.total })}
          </Button>
        )}
        {running && progress && <RunningSummary progress={progress} t={t} />}
        {finished && (
          <div className="windows95-text flex flex-col gap-1 text-xs">
            <span>
              {finished.cancelled
                ? t("anilist.prefetch.cancelled")
                : t("anilist.prefetch.completed")}
            </span>
            <span>
              {t("anilist.prefetch.processed")}: {finished.processed} -{" "}
              {t("anilist.prefetch.fetched")}: {finished.fetched} - {t("anilist.prefetch.skipped")}:{" "}
              {finished.skipped}
            </span>
          </div>
        )}
        {error && (
          <span className="windows95-text text-destructive text-xs">
            {t("anilist.prefetch.error")}: {error}
          </span>
        )}
        {(log.length > 0 || running) && (
          <div className="flex flex-col gap-1">
            {running && (
              <Button onClick={cancel} variant="error" className="h-auto px-2 py-0.5 text-xs">
                {t("anilist.prefetch.stop")}
              </Button>
            )}
            <div
              ref={logRef}
              className="windows95-border windows95-text bg-field h-40 overflow-y-auto p-1 text-xs leading-tight wrap-break-word whitespace-pre-wrap"
            >
              {log.map((line, index) => (
                <div key={`${line}-${index}`}>{line}</div>
              ))}
            </div>
          </div>
        )}
        {finished && (
          <Button onClick={onClose} className="w-full">
            {t("anilist.prefetch.close")}
          </Button>
        )}
        {running && (
          <Button onClick={onClose} className="w-full" variant="outline">
            {t("anilist.prefetch.background")}
          </Button>
        )}
      </div>
    </Modal>
  );
}
