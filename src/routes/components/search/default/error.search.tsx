import { AlertCircle } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useResetScraperSource, useScraperStatuses } from "@/hooks/scraper.status.hook";
import { formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { findScraperStatus, isSourcePaused, retrySeconds } from "@/lib/search/scraper.status.utils";
import type { Source } from "@/types/search/search";

function SearchErrorBar({
  error,
  onRetry,
  source,
}: {
  error: unknown;
  onRetry: () => void;
  source: Source;
}) {
  const { t } = useI18n();
  const detail = formatErrorDetail(error);
  const { data: statuses, refetch: refetchStatuses } = useScraperStatuses(true);
  const reset = useResetScraperSource();
  const seenErrorRef = useRef<unknown>(error);
  const status = findScraperStatus(statuses, source);
  const paused = isSourcePaused(status);
  const openPaused = status?.state === "open";

  useEffect(() => {
    if (seenErrorRef.current === error) return;
    seenErrorRef.current = error;
    void refetchStatuses();
  }, [error, refetchStatuses]);

  const handleReset = useCallback<() => void>(() => {
    if (!status) return;
    reset.mutate(status.source, {
      onSuccess: (result) => {
        if (result) onRetry();
      },
    });
  }, [onRetry, reset, status]);
  let breakerText: string | null = null;

  if (status !== null && paused) {
    const seconds = retrySeconds(status);

    if (status.state === "half_open") breakerText = t("search.breaker.halfOpen");
    else if (status.blocked) breakerText = t("search.breaker.blocked", { seconds });
    else breakerText = t("search.breaker.open", { seconds });
  }

  return (
    <section className="windows95-border bg-surface text-destructive flex flex-col gap-1 px-2 py-1">
      <div className="flex items-center gap-2">
        <AlertCircle className="size-4 shrink-0" aria-hidden />
        <span className="windows95-text min-w-0 flex-1 break-words" role="alert">
          {detail || t("search.error")}
        </span>
        <Button
          className="h-6 shrink-0 px-2 text-xs"
          variant={openPaused ? "secondary" : "default"}
          onClick={onRetry}
        >
          {t("search.retry")}
        </Button>
      </div>
      {breakerText !== null && status !== null && (
        <div className="flex flex-wrap items-center gap-2 pl-6">
          <span className="windows95-text text-hint text-xs">{breakerText}</span>
          {status.state === "open" && (
            <Button
              className="h-6 shrink-0 px-2 text-xs"
              loading={reset.isPending}
              onClick={handleReset}
            >
              {t("search.breaker.reset")}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

export default SearchErrorBar;
