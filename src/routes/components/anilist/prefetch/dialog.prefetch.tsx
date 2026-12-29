import type { RefObject } from "react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { PrefetchProgData, PrefetchSummary } from "@/types/anilist/anilist";
import type { PrefetchSnapshot } from "@/types/anilist/ui";
import { CacheSummary } from "@/routes/components/anilist/prefetch/cache.prefetch";
import PrefetchLog from "@/routes/components/anilist/prefetch/log.prefetch";
import { RunningSummary } from "@/routes/components/anilist/prefetch/running.prefetch";
import PrefetchStatus from "@/routes/components/anilist/prefetch/status.prefetch";

function PrefetchDialog({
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
  progress: PrefetchProgData | null;
  finished: PrefetchSummary | null;
  error: string | null;
  start: (ids?: number[]) => Promise<void>;
  stored: PrefetchSnapshot | null;
  log: string[];
  cancel: () => Promise<void>;
  logRef: RefObject<HTMLDivElement | null>;
}) {
  const idle = !running && !finished && !error;

  return (
    <Modal header={t("anilist.prefetch.title")} onClose={onClose}>
      <div className="flex w-full max-w-full flex-col gap-2">
        <p className="windows95-text text-hint text-xs">{t("anilist.prefetch.background.hint")}</p>
        {backgrounded && running && (
          <p className="windows95-text text-xs font-bold">{t("anilist.prefetch.background")}</p>
        )}
        <CacheSummary progress={progress} finished={finished} t={t} />
        {idle && (
          <Button onClick={() => start()} className="w-full">
            {t("anilist.prefetch.start")}
          </Button>
        )}
        {idle && stored && (
          <Button onClick={() => start(stored.ids)} className="w-full" variant="outline">
            {t("anilist.prefetch.continue", { done: stored.done, total: stored.total })}
          </Button>
        )}
        {running && progress && <RunningSummary progress={progress} t={t} />}
        <PrefetchStatus t={t} finished={finished} error={error} />
        <PrefetchLog t={t} log={log} logRef={logRef} running={running} cancel={cancel} />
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

export default PrefetchDialog;
