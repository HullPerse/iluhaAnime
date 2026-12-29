import { anilistMangaMode } from "@/store/anilist.manga.store";
import { useCell } from "@hullperse/hp_utils/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { anilistApi } from "@/api/anilist.api";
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
import type { AiringEntry } from "@/types/anilist/stats.anilist";
import type { CalendarCell } from "@/types/anilist/stats.anilist";
import type { CalendarWeekDay } from "@/types/anilist/stats.anilist";
import type { StatsMediaRow } from "@/types/anilist/anilist.stats";
import StatsSheet from "@/routes/components/anilist/stats/sheet.stats";

function shiftMonth(
  month: number,
  delta: -1 | 1,
  setYear: React.Dispatch<React.SetStateAction<number>>,
  setMonth: React.Dispatch<React.SetStateAction<number>>,
): void {
  if (month === 0 && delta === -1) {
    setYear((y) => y - 1);
    setMonth(11);

    return;
  }

  if (month === 11 && delta === 1) {
    setYear((y) => y + 1);
    setMonth(0);

    return;
  }

  setMonth((m) => m + delta);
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

  const prevMonth = () => shiftMonth(month, -1, setYear, setMonth);
  const nextMonth = () => shiftMonth(month, 1, setYear, setMonth);

  const listEntries = useMemo<AiringEntry[]>(() => buildAiringEntries(lists), [lists]);
  const seasonEntries = useMemo<AiringEntry[]>(
    () => buildAiringSections(seasonQuery.data ?? []),
    [seasonQuery.data],
  );
  const allEntries = calendarMode === "season" ? seasonEntries : listEntries;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = (new Date(year, month, 1).getDay() + 6) % 7;
  const today = now.getDate();
  const isCurrentMonth = now.getMonth() === month && now.getFullYear() === year;
  const calendarCells = useMemo<CalendarCell[]>(
    () => buildCalendarCells(allEntries, year, month),
    [allEntries, year, month],
  );
  const weekDays = useMemo<CalendarWeekDay[]>(() => buildWeekDays(allEntries), [allEntries]);
  const drillRows = useMemo<StatsMediaRow[]>(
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
    <StatsSheet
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
