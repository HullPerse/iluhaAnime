import type {
  InfiniteData,
  InfiniteQueryObserverResult,
  QueryObserverResult,
} from "@tanstack/react-query";
import { AniListMediaMenu } from "@/routes/components/anilist/card/menu.card";
import { cn } from "cn";
import { useCell } from "@hullperse/hp_utils/react";
import { CalendarDays } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { TabLoader } from "@/components/shared/loader/tab.loader";
import { EmptyState } from "@/components/shared/state/empty.state";
import { seasonLabels } from "@/config/system/labels.config";
import { useAppInfiniteQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import {
  AIRING_TICK_MS,
  airingCountdownSecs,
  collectAiringRows,
  currentAnimeSeason,
  formatAiringCountdown,
  formatAiringLocal,
  groupAiringByDay,
  seasonAiringRows,
} from "@/lib/core/anilist/airing.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { createInterval } from "@hullperse/hp_utils/interval";
import { enterOrSpace } from "@/lib/ui/keyboard.utils";
import { settingsAtoms } from "@/store/settings.store";
import { LOCAL_TIME_ZONE } from "@/lib/core/text/time.utils";
import type { AniListCollection } from "@/types/anilist/anilist";
import type { FilterPage } from "@/types/core/ipc";

export function AiringTab({
  lists,
  onAnimeClick,
}: {
  lists: AniListCollection[];
  onAnimeClick: (id: number) => void;
}) {
  const { t, locale } = useI18n();
  const adult = useCell(settingsAtoms.anilistAdultContent);
  const [mode, setMode] = useState<"list" | "season">("list");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const season = currentAnimeSeason();

  useEffect(() => {
    const { cancel } = createInterval(() => setNowMs(Date.now()), AIRING_TICK_MS);

    return cancel;
  }, []);

  const seasonQuery = useAppInfiniteQuery<FilterPage, Error>("slow", {
    queryKey: queryKeys.anilistSeasonAiringPages(season.season, season.year, adult),
    queryFn: ({ pageParam }) =>
      anilistApi.filterPage({
        adult: adult ? null : false,
        mediaType: "ANIME",
        page: pageParam as number,
        perPage: 50,
        season: season.season,
        seasonYear: season.year,
        sort: ["POPULARITY_DESC"],
        status: "RELEASING",
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages, lastPageParam) => {
      const loaded = allPages.reduce((count, page) => count + page.media.length, 0);

      if (lastPage.media.length < 50 || loaded >= lastPage.total) return undefined;

      return (lastPageParam as number) + 1;
    },
    enabled: mode === "season",
  });

  const seasonMedia = useMemo<import("@/types/anilist/anilist").AniMedia[]>(
    () => seasonQuery.data?.pages.flatMap((page) => page.media) ?? [],
    [seasonQuery.data],
  );

  const statuses = useMemo<string[]>(() => {
    const seen = new Set<string>();

    for (const list of lists) {
      for (const entry of list.entries) {
        if (entry.media.next_airing_at != null) seen.add(entry.list_status);
      }
    }

    return [...seen].sort();
  }, [lists]);

  const rows = useMemo<import("@/types/core/airing").AiringRow[]>(
    () =>
      mode === "list" ? collectAiringRows(lists, statusFilter) : seasonAiringRows(seasonMedia),
    [lists, mode, seasonMedia, statusFilter],
  );
  const days = useMemo<import("@/types/core/airing").AiringDay[]>(
    () => groupAiringByDay(rows),
    [rows],
  );
  const loading = mode === "season" && seasonQuery.isLoading;

  const handleSetMode = useCallback<() => void>(() => setMode("list"), [setMode]);
  const handleClick = useCallback<() => void>(() => {
    setMode("season");
    setStatusFilter("");
  }, [setMode, setStatusFilter]);
  const handleSetStatusFilter = useCallback<() => void>(
    () => setStatusFilter(""),
    [setStatusFilter],
  );
  const handleRefetch = useCallback<
    () => Promise<QueryObserverResult<InfiniteData<FilterPage, unknown>, Error>>
  >(() => seasonQuery.refetch(), [seasonQuery]);
  const handleFetchNextPage = useCallback<
    () => Promise<InfiniteQueryObserverResult<InfiniteData<FilterPage, unknown>, Error>>
  >(() => seasonQuery.fetchNextPage(), [seasonQuery]);

  return (
    <div className="flex flex-col gap-1">
      <renderParts.part1
        mode={mode}
        handleSetMode={handleSetMode}
        t={t}
        handleClick={handleClick}
        season={season}
        statusFilter={statusFilter}
        handleSetStatusFilter={handleSetStatusFilter}
        statuses={statuses}
        setStatusFilter={setStatusFilter}
      />

      <renderParts.part2
        loading={loading}
        mode={mode}
        seasonQuery={seasonQuery}
        t={t}
        handleRefetch={handleRefetch}
        days={days}
        locale={locale}
        nowMs={nowMs}
        onAnimeClick={onAnimeClick}
        handleFetchNextPage={handleFetchNextPage}
      />
    </div>
  );
}

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  mode,
  handleSetMode,
  t,
  handleClick,
  season,
  statusFilter,
  handleSetStatusFilter,
  statuses,
  setStatusFilter,
}: {
  mode: "list" | "season";
  handleSetMode: () => void;
  t: ReturnType<typeof useI18n>["t"];
  handleClick: () => void;
  season: { season: import("@/types/core/airing").AnimeSeason; year: number };
  statusFilter: string;
  handleSetStatusFilter: () => void;
  statuses: string[];
  setStatusFilter: React.Dispatch<React.SetStateAction<string>>;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1">
      <Button
        variant={mode === "list" ? "outline" : "default"}
        className="h-5 px-1.5 text-xs"
        aria-pressed={mode === "list"}
        onClick={handleSetMode}
      >
        {t("anilist.airing.mode.list")}
      </Button>
      <Button
        variant={mode === "season" ? "outline" : "default"}
        className="h-5 px-1.5 text-xs"
        aria-pressed={mode === "season"}
        onClick={handleClick}
      >
        {t("anilist.airing.mode.season")}
      </Button>
      {mode === "season" && (
        <span className="windows95-text text-hint text-xs">
          {t(seasonLabels[season.season] ?? "anilist.season.FALL")} {season.year}
        </span>
      )}
      {mode === "list" && (
        <>
          <Button
            className={cn(
              "windows95-text px-1.5 py-0.5 text-xs",
              statusFilter === ""
                ? "windows95-active-border bg-secondary text-title-text"
                : "windows95-border bg-field",
            )}
            variant="ghost"
            onClick={handleSetStatusFilter}
          >
            {t("anilist.filters.any")}
          </Button>
          {statuses.map((status) => (
            <Button
              key={status}
              className={cn(
                "windows95-text px-1.5 py-0.5 text-xs",
                statusFilter === status
                  ? "windows95-active-border bg-secondary text-title-text"
                  : "windows95-border bg-field",
              )}
              variant="ghost"
              onClick={() => setStatusFilter(status)}
            >
              {status}
            </Button>
          ))}
        </>
      )}
    </div>
  );
}

function renderPart2({
  loading,
  mode,
  seasonQuery,
  t,
  handleRefetch,
  days,
  locale,
  nowMs,
  onAnimeClick,
  handleFetchNextPage,
}: {
  loading: boolean;
  mode: "list" | "season";
  seasonQuery:
    | import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").nt<
        import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").$<
          import("@/types/core/ipc").FilterPage,
          unknown
        >,
        Error
      >
    | import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").rt<
        import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").$<
          import("@/types/core/ipc").FilterPage,
          unknown
        >,
        Error
      >
    | import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").at<
        import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").$<
          import("@/types/core/ipc").FilterPage,
          unknown
        >,
        Error
      >
    | import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").ot<
        import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").$<
          import("@/types/core/ipc").FilterPage,
          unknown
        >,
        Error
      >
    | import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").st<
        import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").$<
          import("@/types/core/ipc").FilterPage,
          unknown
        >,
        Error
      >
    | import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").lt<
        import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").$<
          import("@/types/core/ipc").FilterPage,
          unknown
        >,
        Error
      >;
  t: ReturnType<typeof useI18n>["t"];
  handleRefetch: () => Promise<
    import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").rn<
      import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").$<
        import("@/types/core/ipc").FilterPage,
        unknown
      >,
      Error
    >
  >;
  days: import("@/types/core/airing").AiringDay[];
  locale: "ru";
  nowMs: number;
  onAnimeClick: (id: number) => void;
  handleFetchNextPage: () => Promise<
    import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").ct<
      import("../../../../../node_modules/@tanstack/query-core/build/modern/hydration-DLVsceuB").$<
        import("@/types/core/ipc").FilterPage,
        unknown
      >,
      Error
    >
  >;
}) {
  return loading ? (
    <TabLoader className="min-h-24 p-4" />
  ) : mode === "season" && seasonQuery.isError ? (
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
  ) : days.length === 0 ? (
    <EmptyState
      icon={CalendarDays}
      title={mode === "season" ? t("anilist.airing.season.empty") : t("anilist.airing.empty")}
    />
  ) : (
    <>
      {days.map((day) => (
        <section key={day.dayStartMs} className="mt-1 flex flex-col gap-0.5">
          <span className="windows95-text text-hint text-xs font-bold">
            {new Date(day.dayStartMs).toLocaleDateString(locale, {
              weekday: "long",
              day: "numeric",
              month: "short",
              timeZone: LOCAL_TIME_ZONE,
            })}
          </span>
          <div className="flex flex-col gap-0.5">
            {day.rows.map((row) => {
              const secs = airingCountdownSecs(row.airingAt, nowMs);
              const countdown = formatAiringCountdown(secs, t);

              return (
                <AniListMediaMenu
                  key={row.id}
                  media={{ id: row.id, title: row.title, media_type: "ANIME" }}
                  onOpen={() => onAnimeClick(row.id)}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={row.title}
                    data-vim-target="airing-item"
                    className="windows95-active-border bg-primary hover:bg-surface flex cursor-pointer items-center gap-2 px-1 py-1"
                    onClick={() => onAnimeClick(row.id)}
                    onKeyDown={enterOrSpace(() => onAnimeClick(row.id))}
                  >
                    {row.cover && (
                      <ImageComponent
                        src={row.cover}
                        alt="cover"
                        className="windows95-border h-10 w-7 shrink-0"
                      />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="windows95-font truncate text-xs font-bold">{row.title}</span>
                      <span className="text-hint windows95-font text-xs">
                        {row.episode != null
                          ? `${t("anilist.activity.episode", { n: row.episode })} - `
                          : ""}
                        {countdown
                          ? t("anilist.airing.in", { time: countdown })
                          : (formatAiringLocal(row.airingAt, locale) ?? t("anilist.airing.aired"))}
                      </span>
                    </div>
                  </div>
                </AniListMediaMenu>
              );
            })}
          </div>
        </section>
      ))}
      {seasonQuery.hasNextPage && (
        <Button
          className="windows95-text self-start px-1.5 py-0.5 text-xs"
          variant="outline"
          loading={seasonQuery.isFetchingNextPage}
          onClick={handleFetchNextPage}
        >
          {t("anilist.route.load.more")}
        </Button>
      )}
    </>
  );
}
