import { CalendarDays } from "lucide-react";

import { TabLoader } from "@/components/shared/loader/tab.loader";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { AiringDay } from "@/types/core/airing";

import { AiringDays } from "@/routes/components/anilist/activity/airing/days.activity";

export function AiringContent({
  loading,
  mode,
  isError,
  hasNextPage,
  isFetchingNextPage,
  handleRefetch,
  handleFetchNextPage,
  days,
  locale,
  nowMs,
  onAnimeClick,
}: {
  loading: boolean;
  mode: "list" | "season";
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  handleRefetch: () => Promise<unknown>;
  handleFetchNextPage: () => Promise<unknown>;
  days: AiringDay[];
  locale: "ru";
  nowMs: number;
  onAnimeClick: (id: number) => void;
}) {
  const { t } = useI18n();

  if (loading) return <TabLoader className="min-h-24 p-4" />;

  if (mode === "season" && isError) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 p-4">
        <span className="windows95-text text-hint text-xs">{t("anilist.airing.season.error")}</span>
        <Button
          className="windows95-text px-1.5 py-0.5 text-xs"
          variant="ghost"
          onClick={handleRefetch}
        >
          {t("anilist.activity.retry")}
        </Button>
      </div>
    );
  }

  if (days.length === 0) {
    return (
      <EmptyState
        icon={CalendarDays}
        title={mode === "season" ? t("anilist.airing.season.empty") : t("anilist.airing.empty")}
      />
    );
  }

  return (
    <>
      <AiringDays days={days} locale={locale} nowMs={nowMs} onAnimeClick={onAnimeClick} />
      {hasNextPage && (
        <Button
          className="windows95-text self-start px-1.5 py-0.5 text-xs"
          variant="outline"
          loading={isFetchingNextPage}
          onClick={handleFetchNextPage}
        >
          {t("anilist.route.load.more")}
        </Button>
      )}
    </>
  );
}
