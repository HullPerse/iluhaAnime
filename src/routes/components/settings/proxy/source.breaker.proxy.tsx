import { cn } from "cn";
import { useCallback } from "react";

import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { useResetScraperSource } from "@/hooks/scraper.status.hook";
import { isSourcePaused, retrySeconds } from "@/lib/search/scraper.status.utils";
import type { ScraperSourceStatus } from "@/types/api/scraper";

export function SourceBreakerStatus({ status }: { status: ScraperSourceStatus | null }) {
  const { t } = useI18n();
  const reset = useResetScraperSource();
  const handleReset = useCallback<() => void>(() => {
    if (!status) return;
    reset.mutate(status.source);
  }, [reset, status]);

  if (status === null || (!isSourcePaused(status) && status.lastError === null)) return null;
  const paused = isSourcePaused(status);
  const seconds = retrySeconds(status);
  let message = t("settings.search.breaker.lastError", { error: status.lastError ?? "" });

  if (paused && status.state === "half_open") {
    message = t("settings.search.breaker.halfOpen");
  } else if (paused && status.blocked) {
    message = t("settings.search.breaker.blocked", { seconds });
  } else if (paused) {
    message = t("settings.search.breaker.open", { seconds });
  }

  return (
    <div
      className={cn(
        "windows95-text flex flex-wrap items-center gap-2 text-xs",
        paused ? "text-destructive" : "text-hint",
      )}
    >
      <span className="min-w-0 break-words">{message}</span>
      {status.state === "open" && (
        <Button
          type="button"
          variant="secondary"
          className="h-6 shrink-0 px-2 text-xs"
          loading={reset.isPending}
          onClick={handleReset}
        >
          {t("settings.search.breaker.reset")}
        </Button>
      )}
    </div>
  );
}
