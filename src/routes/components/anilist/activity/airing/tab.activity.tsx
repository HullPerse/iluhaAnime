import type {
  InfiniteData,
  InfiniteQueryObserverResult,
  QueryKey,
  QueryObserverResult,
} from "@tanstack/react-query";
import { useCell } from "@hullperse/hp_utils/react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import { useAppInfiniteQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import {
  AIRING_TICK_MS,
  collectAiringRows,
  currentAnimeSeason,
  groupAiringByDay,
  seasonAiringRows,
} from "@/lib/core/anilist/airing.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { createInterval } from "@hullperse/hp_utils/interval";
import { settingsAtoms } from "@/store/settings.store";
import type { AniListCollection } from "@/types/anilist/anilist";
import type { AiringDay, AiringRow } from "@/types/core/airing";
import type { FilterPage } from "@/types/core/ipc";

import { AiringContent } from "@/routes/components/anilist/activity/airing/content.activity";
import { AiringToolbar } from "@/routes/components/anilist/activity/airing/toolbar.activity";

export function AiringTab({
  lists,
  onAnimeClick,
}: {
  lists: AniListCollection[];
  onAnimeClick: (id: number) => void;
}) {
  const { locale } = useI18n();
  const adult = useCell(settingsAtoms.anilistAdultContent);
  const [mode, setMode] = useState<"list" | "season">("list");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const season = currentAnimeSeason();

  useEffect(() => {
    const { cancel } = createInterval(() => setNowMs(Date.now()), AIRING_TICK_MS);

    return cancel;
  }, []);

  const seasonQuery = useAppInfiniteQuery<
    FilterPage,
    Error,
    InfiniteData<FilterPage>,
    QueryKey,
    number
  >("slow", {
    queryKey: queryKeys.anilistSeasonAiringPages(season.season, season.year, adult),
    queryFn: ({ pageParam }) =>
      anilistApi.filterPage({
        adult: adult ? null : false,
        mediaType: "ANIME",
        page: pageParam,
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

      return lastPageParam + 1;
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

  const rows = useMemo<AiringRow[]>(
    () =>
      mode === "list" ? collectAiringRows(lists, statusFilter) : seasonAiringRows(seasonMedia),
    [lists, mode, seasonMedia, statusFilter],
  );
  const days = useMemo<AiringDay[]>(() => groupAiringByDay(rows), [rows]);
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
      <AiringToolbar
        mode={mode}
        handleSetMode={handleSetMode}
        handleClick={handleClick}
        season={season}
        statusFilter={statusFilter}
        handleSetStatusFilter={handleSetStatusFilter}
        statuses={statuses}
        setStatusFilter={setStatusFilter}
      />
      <AiringContent
        loading={loading}
        mode={mode}
        isError={seasonQuery.isError}
        hasNextPage={seasonQuery.hasNextPage}
        isFetchingNextPage={seasonQuery.isFetchingNextPage}
        handleRefetch={handleRefetch}
        handleFetchNextPage={handleFetchNextPage}
        days={days}
        locale={locale}
        nowMs={nowMs}
        onAnimeClick={onAnimeClick}
      />
    </div>
  );
}
