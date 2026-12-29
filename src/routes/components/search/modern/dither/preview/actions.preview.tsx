import { SmallLoader } from "@/components/shared/loader/small.loader";
import ProgressBar from "@/components/shared/progress.component";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";

function PreviewActions({
  handleSave,
  canSave,
  saving,
  renderStale,
  bakeProgress,
  t,
}: {
  handleSave: () => void;
  canSave: boolean;
  saving: boolean;
  renderStale: boolean;
  bakeProgress: { done: number; total: number } | null;
  t: ReturnType<typeof useI18n>["t"];
}) {
  return (
    <section className="mt-auto flex w-full flex-row items-center justify-center gap-2">
      <Button
        className="w-[90%]"
        variant="success"
        onClick={handleSave}
        disabled={!canSave || saving || renderStale}
      >
        {saving ? (
          bakeProgress && bakeProgress.total > 0 ? (
            <span className="flex w-full items-center gap-2">
              <ProgressBar
                value={bakeProgress.done}
                max={bakeProgress.total}
                className="h-4 flex-1"
              />
              <span className="tabular-nums">
                {Math.round((bakeProgress.done / bakeProgress.total) * 100)}%
              </span>
            </span>
          ) : (
            <SmallLoader />
          )
        ) : (
          t("search.dither.save")
        )}
      </Button>
    </section>
  );
}

export default PreviewActions;
