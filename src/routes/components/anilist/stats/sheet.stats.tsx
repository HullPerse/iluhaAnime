import type { UseQueryResult } from "@tanstack/react-query";
import Modal from "@/components/shared/modal.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { AniListCollection, AniMedia } from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import type { StatsCalendarMode, StatsCalendarView, StatsTab } from "@/types/anilist/stats.anilist";
import type { StatsDrillData } from "@/types/core/overview.stats";
import type { AiringEntry } from "@/types/anilist/stats.anilist";
import type { CalendarCell } from "@/types/anilist/stats.anilist";
import type { CalendarWeekDay } from "@/types/anilist/stats.anilist";
import type { StatsMediaRow } from "@/types/anilist/anilist.stats";
import StatsTabs from "@/routes/components/anilist/stats/tabs.stats";
import StatsBody from "@/routes/components/anilist/stats/body.stats";

function calendarModalWidth(tab: StatsTab, view: StatsCalendarView): string {
  if (tab === "overview") return "w-7xl";

  if (tab === "calendar" && view === "week") return "w-5xl";

  return "w-3xl";
}

function StatsSheet({
  dayTitle,
  drillTitle,
  t,
  onClose,
  backAction,
  tab,
  calendarView,
  setTab,
  manga,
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
  dayTitle: string | null;
  drillTitle: string | null;
  t: ReturnType<typeof useI18n>["t"];
  onClose: () => void;
  backAction: (() => void) | undefined;
  tab: StatsTab;
  calendarView: StatsCalendarView;
  setTab: React.Dispatch<React.SetStateAction<StatsTab>>;
  manga: boolean;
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
    <Modal
      header={dayTitle ?? drillTitle ?? t("anilist.stats.title")}
      onClose={onClose}
      onBack={backAction}
      className={
        dayTitle != null || drillTitle != null ? "w-3xl" : calendarModalWidth(tab, calendarView)
      }
    >
      <StatsTabs tab={tab} setTab={setTab} manga={manga} />
      <StatsBody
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
        seasonQuery={seasonQuery}
        today={today}
        changeCalendarMode={changeCalendarMode}
        changeCalendarView={changeCalendarView}
        setDetailId={setDetailId}
        setSelectedDay={setSelectedDay}
        setDrill={setDrill}
        prevMonth={prevMonth}
        nextMonth={nextMonth}
      />
    </Modal>
  );
}

export default StatsSheet;
