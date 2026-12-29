import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import { useMangaDetailData } from "@/hooks/manga/detail.hook";
import { useI18n } from "@/hooks/i18n.hook";

function DetailStatus({
  isPending,
  t,
  refresh,
  error,
  data,
  refetch,
  missingChapter,
}: {
  isPending: boolean;
  t: ReturnType<typeof useI18n>["t"];
  refresh: ReturnType<typeof useMangaDetailData>["refresh"];
  error: ReturnType<typeof useMangaDetailData>["error"];
  data: ReturnType<typeof useMangaDetailData>["data"];
  refetch: ReturnType<typeof useMangaDetailData>["refetch"];
  missingChapter: boolean;
}) {
  return (
    <>
      {isPending && (
        <div
          role="status"
          className="windows95-border bg-field text-hint flex min-h-40 items-center justify-center gap-2 text-xs"
        >
          <SmallLoader size={3} />
          {t("manga.details.loading")}
        </div>
      )}
      {(refresh.error || (error && !data)) && (
        <div
          role="alert"
          className="windows95-border bg-field flex flex-wrap items-center gap-2 p-2 text-xs"
        >
          {t(refresh.error ? "manga.details.refreshFailed" : "manga.details.failed")}
          <Button
            onClick={async () => {
              if (refresh.error) refresh.mutate();
              else await refetch();
            }}
          >
            {t("manga.search.retry")}
          </Button>
        </div>
      )}
      {missingChapter && <p role="status">{t("manga.reader.chapterUnavailable")}</p>}
    </>
  );
}

export default DetailStatus;
