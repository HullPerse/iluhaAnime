import { listen } from "@tauri-apps/api/event";
import { anilistApi } from "@/api/anilist.api";
import { useI18n } from "@/hooks/i18n.hook";
import { formatProgressLog } from "@/lib/core/system/prefetch.utils";
import { deleteAppCache } from "@/lib/core/system/cache.utils";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { addNotification } from "@/store/notification.store";
import type { PrefetchProgData, PrefetchSummary } from "@/types/anilist/anilist";
import type { PrefetchSnapshot } from "@/types/anilist/ui";

export function usePrefetchActions({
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
  setFinished: React.Dispatch<React.SetStateAction<PrefetchSummary | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  setProgress: React.Dispatch<React.SetStateAction<PrefetchProgData | null>>;
  setLog: React.Dispatch<React.SetStateAction<string[]>>;
  setStored: React.Dispatch<React.SetStateAction<PrefetchSnapshot | null>>;
  mountedRef: React.RefObject<boolean>;
  t: ReturnType<typeof useI18n>["t"];
  persistSnapshot: (ids: number[], payload: PrefetchProgData) => void;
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
