import { useI18n } from "@/hooks/i18n.hook";
import type { PrefetchSummary } from "@/types/anilist/anilist";

function PrefetchStatus({
  t,
  finished,
  error,
}: {
  t: ReturnType<typeof useI18n>["t"];
  finished: PrefetchSummary | null;
  error: string | null;
}) {
  return (
    <>
      {finished && (
        <div className="windows95-text flex flex-col gap-1 text-xs">
          <span>
            {finished.cancelled ? t("anilist.prefetch.cancelled") : t("anilist.prefetch.completed")}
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
    </>
  );
}

export default PrefetchStatus;
