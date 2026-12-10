import ProgressBar from "@/components/shared/progress.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { LibraryRefreshProgress } from "@/lib/manga/libraryRefresh.utils";

export function LibraryRefreshStatus({
  progress,
  onCancel,
}: {
  progress: LibraryRefreshProgress;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const scope = t("manga.library.refreshScope", { scope: progress.scope });
  const count =
    progress.failed > 0
      ? t("manga.library.refreshCountFailed", {
          done: progress.done,
          total: progress.total,
          failed: progress.failed,
        })
      : t("manga.library.refreshCount", { done: progress.done, total: progress.total });
  const failed = progress.failed > 0;

  return (
    <div
      role="status"
      aria-live="polite"
      className="windows95-active-border bg-field flex min-w-0 items-center gap-2 px-1 py-0.5"
    >
      <span className="windows95-text text-text shrink-0 text-xs">{scope}</span>
      <ProgressBar
        value={progress.done}
        max={progress.total}
        indeterminate={progress.total === 0}
        className="h-3 min-w-0 flex-1"
        barClassName={failed ? "bg-destructive" : undefined}
        ariaLabel={`${scope}, ${count}`}
      />
      {progress.total > 0 && (
        <span
          className={`shrink-0 text-xs tabular-nums ${failed ? "text-destructive" : "text-text"}`}
        >
          {count}
        </span>
      )}
      <Button variant="secondary" className="h-5 shrink-0 px-1.5 text-xs" onClick={onCancel}>
        {t("common.cancel")}
      </Button>
    </div>
  );
}
