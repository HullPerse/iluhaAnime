import { anilistMangaMode } from "@/store/anilist.manga.store";
import { useCell } from "@hullperse/hp_utils/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import Modal from "@/components/shared/modal.component";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { monthLabel } from "@/lib/core/anilist/activity.utils";
import { currentAnimeSeason } from "@/lib/core/anilist/airing.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { buildMediaRows } from "@/lib/anilist/anilist.stats.utils";
import {
  buildAiringEntries,
  buildCalendarCells,
  buildAiringSections,
  buildWeekDays,
} from "@/lib/anilist/stats.calendar.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { ActivityDetailBundle, AniListCollection, AniMedia } from "@/types/anilist/anilist";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import type { StatsCalendarMode, StatsCalendarView, StatsTab } from "@/types/anilist/stats.anilist";
import type { StatsDrillData } from "@/types/core/overview.stats";

import { InlineDetail } from "@/routes/components/anilist/detail/inline.detail";
import { StatsModalContent } from "@/routes/components/anilist/stats/modal/content.modal";
import { TabButtons } from "@/routes/components/anilist/stats/modal/tabs.modal";

function calendarModalWidth(tab: StatsTab, view: StatsCalendarView): string {
  if (tab === "overview") return "w-7xl";

  if (tab === "calendar" && view === "week") return "w-5xl";

  return "w-3xl";
}

function StatsModal({
  lists,
  userId,
  scoreFormat,
  onClose,
  detail,
}: {
  lists: AniListCollection[];
  userId: number | null;
  scoreFormat: AnilistScoreFormat;
  onClose: () => void;
  detail: ActivityDetailBundle;
}) {
  const manga = useCell(anilistMangaMode);
  const { t, locale } = useI18n();
  const now = useMemo<Date>(() => new Date(), []);
  const [tab, setTab] = useState<StatsTab>("overview");
  const [detailId, setDetailId] = useState<number | null>(null);
  const [drill, setDrill] = useState<StatsDrillData | null>(null);
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth());
  const [selectedDay, setSelectedDay] = useState<null | number>(null);
  const [calendarMode, setCalendarMode] = useState<StatsCalendarMode>("list");
  const [calendarView, setCalendarView] = useState<StatsCalendarView>("month");
  const adult = useCell(settingsAtoms.anilistAdultContent);
  const lastTabRef = useRef<StatsTab>(tab);
  const season = currentAnimeSeason();
  const seasonQuery = useAppQuery<AniMedia[]>("slow", {
    queryKey: queryKeys.anilistSeasonAiring(season.season, season.year, adult),
    queryFn: () =>
      anilistApi.search({
        adult: adult ? null : false,
        maxPages: 1,
        perPage: 50,
        season: season.season,
        seasonYear: season.year,
        sort: ["POPULARITY_DESC"],
        status: "RELEASING",
      }),
    enabled: tab === "calendar" && calendarMode === "season",
  });

  useEffect(() => {
    if (lastTabRef.current === tab) return;
    lastTabRef.current = tab;
    setSelectedDay(null);
    setDrill(null);
  }, [tab]);

  const prevMonth = () => {
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);

      return;
    }

    setMonth((m) => m - 1);
  };

  const nextMonth = () => {
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);

      return;
    }

    setMonth((m) => m + 1);
  };

  const listEntries = useMemo<import("@/types/anilist/stats.anilist").AiringEntry[]>(
    () => buildAiringEntries(lists),
    [lists],
  );
  const seasonEntries = useMemo<import("@/types/anilist/stats.anilist").AiringEntry[]>(
    () => buildAiringSections(seasonQuery.data ?? []),
    [seasonQuery.data],
  );
  const allEntries = calendarMode === "season" ? seasonEntries : listEntries;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = (new Date(year, month, 1).getDay() + 6) % 7;
  const today = now.getDate();
  const isCurrentMonth = now.getMonth() === month && now.getFullYear() === year;
  const calendarCells = useMemo<import("@/types/anilist/stats.anilist").CalendarCell[]>(
    () => buildCalendarCells(allEntries, year, month),
    [allEntries, year, month],
  );
  const weekDays = useMemo<import("@/types/anilist/stats.anilist").CalendarWeekDay[]>(
    () => buildWeekDays(allEntries),
    [allEntries],
  );
  const drillRows = useMemo<import("@/types/anilist/anilist.stats").StatsMediaRow[]>(
    () => (drill == null ? [] : buildMediaRows(drill.ids, lists)),
    [drill, lists],
  );
  const changeCalendarMode = (next: StatsCalendarMode) => {
    if (next === calendarMode) return;
    setCalendarMode(next);
    setSelectedDay(null);
    setDrill(null);
  };

  const changeCalendarView = (next: StatsCalendarView) => {
    if (next === calendarView) return;
    setCalendarView(next);
    setSelectedDay(null);
    setDrill(null);
  };

  const handleSetDetailId = useCallback<() => void>(() => setDetailId(null), [setDetailId]);

  if (detailId != null) {
    return (
      <InlineDetail
        initialId={detailId}
        detail={detail}
        onBack={handleSetDetailId}
        onClose={onClose}
      />
    );
  }

  const dayTitle =
    tab === "calendar" && selectedDay != null
      ? `${selectedDay} ${monthLabel(month, locale, "long")} ${year}`
      : null;
  const drillTitle = drill == null || dayTitle != null ? null : drill.title;

  let backAction: (() => void) | undefined;

  if (dayTitle != null) {
    backAction = () => setSelectedDay(null);
  } else if (drillTitle != null) {
    backAction = () => setDrill(null);
  }

  const dayEntries = selectedDay == null ? [] : (calendarCells[selectedDay - 1]?.entries ?? []);

  return (
    <renderParts.part3
      dayTitle={dayTitle}
      drillTitle={drillTitle}
      t={t}
      onClose={onClose}
      backAction={backAction}
      tab={tab}
      calendarView={calendarView}
      setTab={setTab}
      manga={manga}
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
  );
}

export default StatsModal;

const renderParts = { part1: renderPart1, part2: renderPart2, part3: renderPart3 };

function renderPart1({
  tab,
  setTab,
  manga,
}: {
  tab: import("@/types/anilist/stats.anilist").StatsTab;
  setTab: React.Dispatch<React.SetStateAction<import("@/types/anilist/stats.anilist").StatsTab>>;
  manga: boolean;
}) {
  return <TabButtons tab={tab} onTab={setTab} manga={manga} />;
}

function renderPart2({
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
  tab: import("@/types/anilist/stats.anilist").StatsTab;
  drill: import("@/types/core/overview.stats").StatsDrillData | null;
  drillRows: import("@/types/anilist/anilist.stats").StatsMediaRow[];
  scoreFormat: import("@/types/anilist/anilist.score").AnilistScoreFormat;
  lists: import("@/types/anilist/anilist").AniListCollection[];
  userId: number | null;
  selectedDay: number | null;
  dayEntries: import("@/types/anilist/stats.anilist").AiringEntry[];
  month: number;
  year: number;
  firstDay: number;
  daysInMonth: number;
  calendarCells: import("@/types/anilist/stats.anilist").CalendarCell[];
  calendarMode: import("@/types/anilist/stats.anilist").StatsCalendarMode;
  calendarView: import("@/types/anilist/stats.anilist").StatsCalendarView;
  weekDays: import("@/types/anilist/stats.anilist").CalendarWeekDay[];
  isCurrentMonth: boolean;
  seasonQuery: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    import("@/types/anilist/anilist").AniMedia[],
    Error
  >;
  today: number;
  changeCalendarMode: (next: import("@/types/anilist/stats.anilist").StatsCalendarMode) => void;
  changeCalendarView: (next: import("@/types/anilist/stats.anilist").StatsCalendarView) => void;
  setDetailId: React.Dispatch<React.SetStateAction<number | null>>;
  setSelectedDay: React.Dispatch<React.SetStateAction<number | null>>;
  setDrill: React.Dispatch<
    React.SetStateAction<import("@/types/core/overview.stats").StatsDrillData | null>
  >;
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

function renderPart3({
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
  tab: import("@/types/anilist/stats.anilist").StatsTab;
  calendarView: import("@/types/anilist/stats.anilist").StatsCalendarView;
  setTab: React.Dispatch<React.SetStateAction<import("@/types/anilist/stats.anilist").StatsTab>>;
  manga: boolean;
  drill: import("@/types/core/overview.stats").StatsDrillData | null;
  drillRows: import("@/types/anilist/anilist.stats").StatsMediaRow[];
  scoreFormat: import("@/types/anilist/anilist.score").AnilistScoreFormat;
  lists: import("@/types/anilist/anilist").AniListCollection[];
  userId: number | null;
  selectedDay: number | null;
  dayEntries: import("@/types/anilist/stats.anilist").AiringEntry[];
  month: number;
  year: number;
  firstDay: number;
  daysInMonth: number;
  calendarCells: import("@/types/anilist/stats.anilist").CalendarCell[];
  calendarMode: import("@/types/anilist/stats.anilist").StatsCalendarMode;
  weekDays: import("@/types/anilist/stats.anilist").CalendarWeekDay[];
  isCurrentMonth: boolean;
  seasonQuery: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    import("@/types/anilist/anilist").AniMedia[],
    Error
  >;
  today: number;
  changeCalendarMode: (next: import("@/types/anilist/stats.anilist").StatsCalendarMode) => void;
  changeCalendarView: (next: import("@/types/anilist/stats.anilist").StatsCalendarView) => void;
  setDetailId: React.Dispatch<React.SetStateAction<number | null>>;
  setSelectedDay: React.Dispatch<React.SetStateAction<number | null>>;
  setDrill: React.Dispatch<
    React.SetStateAction<import("@/types/core/overview.stats").StatsDrillData | null>
  >;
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
      <renderParts.part1 tab={tab} setTab={setTab} manga={manga} />
      <renderParts.part2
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
