import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/hooks/i18n.hook";
import { readAppCache, writeAppCache } from "@/lib/core/system/cache.utils";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import type { PrefetchProgData, PrefetchSummary } from "@/types/anilist/anilist";
import type { PrefetchSnapshot } from "@/types/anilist/ui";
import type { AniPrefetchProps as Props } from "@/types/anilist/ui";
import { usePrefetchActions } from "@/hooks/anilist/prefetch/actions.hook";
import PrefetchDialog from "@/routes/components/anilist/prefetch/dialog.prefetch";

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

  const { start, cancel } = usePrefetchActions({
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
    <PrefetchDialog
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
