import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { CELL_GAP, CELL_LEVELS, CELL_SIZE } from "@/config/anilist/activity.config";
import { useI18n } from "@/hooks/i18n.hook";
import {
  buildActivityMap,
  buildYearGrid,
  dayKey,
  monthLabel,
  selectInitialDayKey,
} from "@/lib/core/anilist/activity.utils";
import { enterOrSpace } from "@/lib/ui/keyboard.utils";
import { LOCAL_TIME_ZONE } from "@/lib/core/text/time.utils";
import type { AniListCollection } from "@/types/anilist/anilist";

export function CalendarTab({
  lists,
  onAnimeClick,
}: {
  lists: AniListCollection[];
  onAnimeClick: (id: number) => void;
}) {
  const { t, locale } = useI18n();
  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());

  const activity = useMemo<ReturnType<typeof buildActivityMap>>(
    () => buildActivityMap(lists, t),
    [lists, t],
  );
  const grid = useMemo<ReturnType<typeof buildYearGrid>>(
    () => buildYearGrid(year, activity),
    [year, activity],
  );

  const [selectedKey, setSelectedKey] = useState<string | null>(() =>
    selectInitialDayKey(activity, year),
  );

  useEffect(() => {
    setSelectedKey((prev) => prev ?? selectInitialDayKey(activity, year));
  }, [activity, year]);

  const pitch = CELL_SIZE + CELL_GAP;
  const formatDay = (date: Date) => date.toLocaleDateString(locale, { timeZone: LOCAL_TIME_ZONE });

  const activeKey = selectedKey;
  const activeActivity = activeKey ? activity.get(activeKey) : undefined;

  const goYear = (next: number) => {
    const clamped = Math.min(next, now.getFullYear());
    setYear(clamped);
    setSelectedKey(selectInitialDayKey(activity, clamped));
  };

  const goPrevYear = () => goYear(year - 1);
  const goNextYear = () => goYear(year + 1);

  const handleSetSelectedKey = useCallback<() => void>(
    () => setSelectedKey(selectInitialDayKey(activity, year)),
    [setSelectedKey, activity, year],
  );

  return (
    <div className="flex w-full flex-col gap-2">
      <renderParts.part3
        goPrevYear={goPrevYear}
        t={t}
        year={year}
        grid={grid}
        goNextYear={goNextYear}
        now={now}
        pitch={pitch}
        locale={locale}
        activeKey={activeKey}
        formatDay={formatDay}
        setSelectedKey={setSelectedKey}
        activeActivity={activeActivity}
        handleSetSelectedKey={handleSetSelectedKey}
        onAnimeClick={onAnimeClick}
      />

      <renderParts.part4 t={t} />
    </div>
  );
}

const renderParts = {
  part1: renderPart1,
  part2: renderPart2,
  part3: renderPart3,
  part4: renderPart4,
};

function renderPart1({
  grid,
  pitch,
  locale,
  year,
  now,
  activeKey,
  t,
  formatDay,
  setSelectedKey,
}: {
  grid: {
    columns: { month: number; cells: import("@/types/anilist/anilist").YearGridCell[] }[];
    totalCount: number;
  };
  pitch: number;
  locale: "ru";
  year: number;
  now: Date;
  activeKey: string | null;
  t: ReturnType<typeof useI18n>["t"];
  formatDay: (date: Date) => string;
  setSelectedKey: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  return (
    <section className="windows95-border bg-field flex h-full min-w-0 flex-1 flex-col overflow-x-auto">
      <div className="flex min-h-0 flex-1 flex-col p-2">
        <div className="relative mb-0.5 h-4">
          {grid.columns.map((col, ci) => {
            if (col.month === grid.columns[ci - 1]?.month) return null;
            let run = 1;

            while (grid.columns[ci + run]?.month === col.month) run += 1;

            if (run < 4) return null;

            return (
              <span
                key={`m${ci}`}
                className="windows95-font text-text absolute top-0 truncate text-xs leading-4"
                style={{
                  left: ci * pitch,
                  maxWidth: run * pitch - 6,
                }}
              >
                {monthLabel(col.month, locale)}
              </span>
            );
          })}
        </div>
        <div className="flex gap-1">
          {grid.columns.map((col, ci) => (
            <div key={ci} className="flex flex-col gap-1">
              {col.cells.map((cell, r) => {
                const isToday =
                  year === now.getFullYear() && cell.date.toDateString() === now.toDateString();
                const key = dayKey(cell.date);
                const isActive = cell.count > 0;
                const isSelected = key === activeKey;

                return (
                  <Button
                    variant="bare"
                    size="none"
                    key={r}
                    disabled={!isActive}
                    aria-pressed={isSelected}
                    aria-label={t("anilist.activity.day.summary", {
                      date: formatDay(cell.date),
                      count: cell.count,
                    })}
                    className="focus-visible:outline-text border-muted shrink-0 border focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-dotted disabled:cursor-default"
                    style={{
                      width: CELL_SIZE,
                      height: CELL_SIZE,
                      backgroundColor: CELL_LEVELS[cell.level] || undefined,
                      outline: isSelected ? "1px solid var(--color-highlight)" : undefined,
                      outlineOffset: 1,
                      boxShadow: isToday ? "0 0 0 1px var(--color-secondary) inset" : undefined,
                    }}
                    onClick={() => setSelectedKey(key)}
                    title={
                      cell.count > 0
                        ? `${formatDay(cell.date)}: ${cell.count}`
                        : formatDay(cell.date)
                    }
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function renderPart2({
  activeActivity,
  activeKey,
  formatDay,
  handleSetSelectedKey,
  t,
  onAnimeClick,
}: {
  activeActivity: import("@/types/anilist/anilist").DayActivity | undefined;
  activeKey: string | null;
  formatDay: (date: Date) => string;
  handleSetSelectedKey: () => void;
  t: ReturnType<typeof useI18n>["t"];
  onAnimeClick: (id: number) => void;
}) {
  return (
    <section className="windows95-border bg-field flex h-full shrink-0 flex-col overflow-hidden md:w-64">
      {activeActivity ? (
        <div className="flex min-h-0 flex-col">
          <div className="border-muted/40 flex items-center justify-between border-b px-2 py-1">
            <span className="windows95-text text-xs font-bold">
              {activeKey
                ? formatDay(
                    new Date(
                      Number(activeKey.split("-")[0]),
                      Number(activeKey.split("-")[1]) - 1,
                      Number(activeKey.split("-")[2]),
                    ),
                  )
                : ""}
            </span>
            <Button
              onClick={handleSetSelectedKey}
              className="windows95-text px-1 py-0 text-xs"
              variant="ghost"
            >
              {t("common.close")}
            </Button>
          </div>
          <div className="border-muted/40 text-hint windows95-text flex flex-col gap-0.5 border-b px-2 py-0.5 text-xs">
            <span>
              {t("anilist.activity.event.added")}: {activeActivity.added}
            </span>
            <span>
              {t("anilist.activity.event.progress")}: {activeActivity.progress}
            </span>
            <span>
              {t("anilist.activity.event.completed")}: {activeActivity.completed}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {activeActivity.items.map((item) => (
              <AniListMediaMenu key={item.id} media={item} onOpen={() => onAnimeClick(item.id)}>
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={item.title}
                  data-vim-target="activity-item"
                  className="border-muted/40 hover:bg-surface flex cursor-pointer items-center gap-2 border-b px-2 py-1"
                  onClick={() => onAnimeClick(item.id)}
                  onKeyDown={enterOrSpace(() => onAnimeClick(item.id))}
                >
                  {item.cover && (
                    <ImageComponent
                      src={item.cover}
                      alt="cover"
                      className="windows95-border h-10 w-7 shrink-0"
                    />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="windows95-font truncate text-xs">{item.title}</span>
                    <span className="text-hint windows95-font text-xs">
                      {item.events}
                      {item.progress != null &&
                        ` - ${t("anilist.activity.episode", {
                          n: item.progress,
                        })}`}
                    </span>
                  </div>
                </div>
              </AniListMediaMenu>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center p-3">
          <span className="windows95-text text-hint text-center text-xs">
            {t("anilist.activity.day.hint")}
          </span>
        </div>
      )}
    </section>
  );
}

function renderPart3({
  goPrevYear,
  t,
  year,
  grid,
  goNextYear,
  now,
  pitch,
  locale,
  activeKey,
  formatDay,
  setSelectedKey,
  activeActivity,
  handleSetSelectedKey,
  onAnimeClick,
}: {
  goPrevYear: () => void;
  t: ReturnType<typeof useI18n>["t"];
  year: number;
  grid: {
    columns: { month: number; cells: import("@/types/anilist/anilist").YearGridCell[] }[];
    totalCount: number;
  };
  goNextYear: () => void;
  now: Date;
  pitch: number;
  locale: "ru";
  activeKey: string | null;
  formatDay: (date: Date) => string;
  setSelectedKey: React.Dispatch<React.SetStateAction<string | null>>;
  activeActivity: import("@/types/anilist/anilist").DayActivity | undefined;
  handleSetSelectedKey: () => void;
  onAnimeClick: (id: number) => void;
}) {
  return (
    <>
      <section className="flex items-center justify-between px-1">
        <Button
          onClick={goPrevYear}
          size="icon"
          className="size-6"
          aria-label={t("anilist.activity.prev.year")}
        >
          <ChevronLeft className="size-3" />
        </Button>
        <span className="windows95-text text-xs font-bold">
          {year} - {t("anilist.activity.events.count", { count: grid.totalCount })}
        </span>
        <Button
          onClick={goNextYear}
          size="icon"
          className="size-6"
          disabled={year >= now.getFullYear()}
          aria-label={t("anilist.activity.next.year")}
        >
          <ChevronRight className="size-3" />
        </Button>
      </section>

      <div className="flex h-80 flex-col items-stretch gap-2 md:flex-row">
        <renderParts.part1
          grid={grid}
          pitch={pitch}
          locale={locale}
          year={year}
          now={now}
          activeKey={activeKey}
          t={t}
          formatDay={formatDay}
          setSelectedKey={setSelectedKey}
        />

        <renderParts.part2
          activeActivity={activeActivity}
          activeKey={activeKey}
          formatDay={formatDay}
          handleSetSelectedKey={handleSetSelectedKey}
          t={t}
          onAnimeClick={onAnimeClick}
        />
      </div>
    </>
  );
}

function renderPart4({ t }: { t: ReturnType<typeof useI18n>["t"] }) {
  return (
    <div className="windows95-text text-hint flex items-center justify-end gap-1 px-1 text-xs">
      <span>{t("anilist.activity.legend.less")}</span>
      {CELL_LEVELS.map((color) => (
        <span
          key={color}
          aria-hidden="true"
          className="border-muted inline-block shrink-0 border"
          style={{ width: 11, height: 11, backgroundColor: color }}
        />
      ))}
      <span>{t("anilist.activity.legend.more")}</span>
    </div>
  );
}
