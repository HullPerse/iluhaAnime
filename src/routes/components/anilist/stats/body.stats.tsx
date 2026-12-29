import type { UseQueryResult } from "@tanstack/react-query";
import type { AniListCollection, AniMedia } from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import type { StatsCalendarMode, StatsCalendarView, StatsTab } from "@/types/anilist/stats.anilist";
import type { StatsDrillData } from "@/types/core/overview.stats";
import { StatsModalContent } from "@/routes/components/anilist/stats/modal/content.modal";
import type { AiringEntry } from "@/types/anilist/stats.anilist";
import type { CalendarCell } from "@/types/anilist/stats.anilist";
import type { CalendarWeekDay } from "@/types/anilist/stats.anilist";
import type { StatsMediaRow } from "@/types/anilist/anilist.stats";

function StatsBody({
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
  seasonQuery,
  today,
  changeCalendarMode,
  changeCalendarView,
  setDetailId,
  setSelectedDay,
  setDrill,
  prevMonth,
  nextMonth,
}: {
  tab: StatsTab;
  drill: StatsDrillData | null;
  drillRows: StatsMediaRow[];
  scoreFormat: AnilistScoreFormat;
  lists: AniListCollection[];
  userId: number | null;
  selectedDay: number | null;
  dayEntries: AiringEntry[];
  month: number;
  year: number;
  firstDay: number;
  daysInMonth: number;
  calendarCells: CalendarCell[];
  calendarMode: StatsCalendarMode;
  calendarView: StatsCalendarView;
  weekDays: CalendarWeekDay[];
  isCurrentMonth: boolean;
  seasonQuery: UseQueryResult<AniMedia[], Error>;
  today: number;
  changeCalendarMode: (next: StatsCalendarMode) => void;
  changeCalendarView: (next: StatsCalendarView) => void;
  setDetailId: React.Dispatch<React.SetStateAction<number | null>>;
  setSelectedDay: React.Dispatch<React.SetStateAction<number | null>>;
  setDrill: React.Dispatch<React.SetStateAction<StatsDrillData | null>>;
  prevMonth: () => void;
  nextMonth: () => void;
}) {
  return (
    <StatsModalContent
      tab={tab}
      drill={drill}
      drillRows={drillRows}
      scoreFormat={scoreFormat}
      lists={lists}
      userId={userId}
      selectedDay={selectedDay}
      dayEntries={dayEntries}
      month={month}
      year={year}
      firstDay={firstDay}
      daysInMonth={daysInMonth}
      calendarCells={calendarCells}
      calendarMode={calendarMode}
      calendarView={calendarView}
      weekDays={weekDays}
      isCurrentMonth={isCurrentMonth}
      seasonError={seasonQuery.isError}
      seasonLoading={seasonQuery.isLoading}
      today={today}
      onCalendarMode={changeCalendarMode}
      onCalendarView={changeCalendarView}
      onOpenDetail={setDetailId}
      onSelectDay={setSelectedDay}
      onDrill={(data) => {
        setSelectedDay(null);
        setDrill(data);
      }}
      onPrevMonth={prevMonth}
      onNextMonth={nextMonth}
      onRetrySeason={() => seasonQuery.refetch()}
    />
  );
}

export default StatsBody;
