import { TabLoader } from "@/components/shared/loader/tab.loader";
import { Button } from "@/components/ui/button.component";
import { seasonLabels } from "@/config/system/labels.config";
import { useI18n } from "@/hooks/i18n.hook";
import { currentAnimeSeason } from "@/lib/core/anilist/airing.utils";
import type { StatsModalProps } from "@/types/anilist/stats.anilist";

import { MediaRows } from "@/routes/components/anilist/stats/media.rows.stats";
import { StatsOverview } from "@/routes/components/anilist/stats/overview.stats";
import { CalendarGrid } from "@/routes/components/anilist/stats/modal/calendar.grid.modal";
import { CalendarHeader } from "@/routes/components/anilist/stats/modal/calendar.header.modal";
import { DayEntriesList } from "@/routes/components/anilist/stats/modal/day.entries.modal";
import { StatsReleases } from "@/routes/components/anilist/stats/modal/releases.modal";
import { WeekBoard } from "@/routes/components/anilist/stats/modal/week.board.modal";

export function StatsModalContent({
  tab,
  drill,
  drillRows,
  scoreFormat,
  lists,
  userId,
  selectedDay,
  dayEntries,
  month,
  year,
  firstDay,
  daysInMonth,
  calendarCells,
  calendarMode,
  calendarView,
  weekDays,
  isCurrentMonth,
  seasonError,
  seasonLoading,
  today,
  onCalendarMode,
  onCalendarView,
  onOpenDetail,
  onSelectDay,
  onDrill,
  onPrevMonth,
  onNextMonth,
  onRetrySeason,
}: StatsModalProps) {
  const { t } = useI18n();
  const season = currentAnimeSeason();

  if (drill != null) {
    return <MediaRows rows={drillRows} scoreFormat={scoreFormat} onOpen={onOpenDetail} />;
  }

  if (tab === "overview") {
    return (
      <StatsOverview userId={userId} scoreFormat={scoreFormat} lists={lists} onDrill={onDrill} />
    );
  }

  if (tab === "released") {
    return <StatsReleases onAnimeClick={onOpenDetail} lists={lists} />;
  }

  if (selectedDay != null) {
    return (
      <div className="flex flex-col gap-2">
        <DayEntriesList dayEntries={dayEntries} onEntryClick={onOpenDetail} />
      </div>
    );
  }

  return (
    <renderParts.part1
      calendarMode={calendarMode}
      onCalendarMode={onCalendarMode}
      t={t}
      season={season}
      calendarView={calendarView}
      onCalendarView={onCalendarView}
      seasonLoading={seasonLoading}
      seasonError={seasonError}
      onRetrySeason={onRetrySeason}
      weekDays={weekDays}
      onOpenDetail={onOpenDetail}
      month={month}
      year={year}
      onPrevMonth={onPrevMonth}
      onNextMonth={onNextMonth}
      firstDay={firstDay}
      daysInMonth={daysInMonth}
      calendarCells={calendarCells}
      isCurrentMonth={isCurrentMonth}
      today={today}
      onSelectDay={onSelectDay}
    />
  );
}

const renderParts = { part1: renderPart1 };

function renderPart1({
  calendarMode,
  onCalendarMode,
  t,
  season,
  calendarView,
  onCalendarView,
  seasonLoading,
  seasonError,
  onRetrySeason,
  weekDays,
  onOpenDetail,
  month,
  year,
  onPrevMonth,
  onNextMonth,
  firstDay,
  daysInMonth,
  calendarCells,
  isCurrentMonth,
  today,
  onSelectDay,
}: {
  calendarMode: import("@/types/anilist/stats.anilist").StatsCalendarMode;
  onCalendarMode: (mode: import("@/types/anilist/stats.anilist").StatsCalendarMode) => void;
  t: ReturnType<typeof useI18n>["t"];
  season: { season: import("@/types/core/airing").AnimeSeason; year: number };
  calendarView: import("@/types/anilist/stats.anilist").StatsCalendarView;
  onCalendarView: (view: import("@/types/anilist/stats.anilist").StatsCalendarView) => void;
  seasonLoading: boolean;
  seasonError: boolean;
  onRetrySeason: () => void;
  weekDays: import("@/types/anilist/stats.anilist").CalendarWeekDay[];
  onOpenDetail: (id: number) => void;
  month: number;
  year: number;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  firstDay: number;
  daysInMonth: number;
  calendarCells: import("@/types/anilist/stats.anilist").CalendarCell[];
  isCurrentMonth: boolean;
  today: number;
  onSelectDay: (day: number | null) => void;
}) {
  return (
    <div className="flex flex-col">
      <div className="mb-1 flex flex-wrap items-center gap-1">
        <Button
          variant={calendarMode === "list" ? "outline" : "default"}
          className="h-5 px-1.5 text-xs"
          aria-pressed={calendarMode === "list"}
          onClick={() => onCalendarMode("list")}
        >
          {t("anilist.airing.mode.list")}
        </Button>
        <Button
          variant={calendarMode === "season" ? "outline" : "default"}
          className="h-5 px-1.5 text-xs"
          aria-pressed={calendarMode === "season"}
          onClick={() => onCalendarMode("season")}
        >
          {t("anilist.airing.mode.season")}
        </Button>
        {calendarMode === "season" && (
          <span className="windows95-text text-hint text-xs">
            {t(seasonLabels[season.season] ?? "anilist.season.FALL")} {season.year}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant={calendarView === "month" ? "outline" : "default"}
            className="h-5 px-1.5 text-xs"
            aria-pressed={calendarView === "month"}
            onClick={() => onCalendarView("month")}
          >
            {t("anilist.stats.calendar.view.month")}
          </Button>
          <Button
            variant={calendarView === "week" ? "outline" : "default"}
            className="h-5 px-1.5 text-xs"
            aria-pressed={calendarView === "week"}
            onClick={() => onCalendarView("week")}
          >
            {t("anilist.stats.calendar.view.week")}
          </Button>
        </div>
      </div>
      {calendarMode === "season" && seasonLoading ? (
        <TabLoader className="min-h-24 p-4" />
      ) : calendarMode === "season" && seasonError ? (
        <div className="flex flex-col items-center justify-center gap-2 p-4">
          <span className="windows95-text text-hint text-xs">
            {t("anilist.airing.season.error")}
          </span>
          <Button className="h-5 px-1.5 text-xs" onClick={onRetrySeason}>
            {t("anilist.activity.retry")}
          </Button>
        </div>
      ) : calendarView === "week" ? (
        <WeekBoard weekDays={weekDays} onEntryClick={onOpenDetail} />
      ) : (
        <>
          <CalendarHeader month={month} year={year} onPrev={onPrevMonth} onNext={onNextMonth} />
          <CalendarGrid
            firstDay={firstDay}
            daysInMonth={daysInMonth}
            calendarCells={calendarCells}
            isCurrentMonth={isCurrentMonth}
            today={today}
            onEntryClick={onOpenDetail}
            onDayClick={onSelectDay}
            month={month}
            year={year}
          />
        </>
      )}
    </div>
  );
}
