import { useCell } from "@hullperse/hp_utils/react";
import { anilistMangaMode } from "@/store/anilist.manga.store";
import { cn } from "cn";
import { CalendarDays, List, MessageSquare } from "lucide-react";
import { useMemo, useState } from "react";

import { anilistApi } from "@/api/anilist.api";
import { TabLoader } from "@/components/shared/loader/tab.loader";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { ACTIVITY_STATUS_FILTERS } from "@/config/anilist/activity.config";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { groupLabel, buildScoreByMedia } from "@/lib/core/anilist/activity.utils";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import type { AniActivity, AniListCollection } from "@/types/anilist/anilist";

import { FeedItem } from "@/routes/components/anilist/activity/feed.item.activity";

export function FeedTab({
  userId,
  friendIds,
  lists,
  onAnimeClick,
}: {
  userId: number;
  friendIds: number[];
  lists: AniListCollection[];
  onAnimeClick: (id: number) => void;
}) {
  const manga = useCell(anilistMangaMode);
  const { t, locale } = useI18n();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [includeFriends, setIncludeFriends] = useState<boolean>(false);
  const activityUserIds = useMemo<number[]>(() => {
    const ids = includeFriends ? [userId, ...friendIds] : [userId];

    return [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))].sort((a, b) => a - b);
  }, [friendIds, includeFriends, userId]);

  const { data, isLoading, isError, error, refetch } = useAppQuery("slow", {
    queryKey: [...queryKeys.activity(activityUserIds), manga],
    queryFn: () => anilistApi.getActivity(activityUserIds, manga ? "MANGA" : "ANIME"),
    enabled: userId > 0,
  });

  const scoresByMedia = useMemo<Map<number, number>>(() => buildScoreByMedia(lists), [lists]);

  const listItems = useMemo<Map<string, AniActivity[]>>(() => {
    const activities = (data ?? []).filter(
      (activity) =>
        activity.activity_type === "list" &&
        activity.media_id != null &&
        (statusFilter === "" || activity.status === statusFilter),
    );

    const filtered =
      activities.length > 0 || includeFriends
        ? activities
        : lists.flatMap((list) =>
            list.entries
              .filter((entry) => statusFilter === "" || entry.list_status === statusFilter)
              .map<AniActivity>((entry) => ({
                id: entry.media.id,
                created_at: entry.created_at ?? 0,
                activity_type: "list",
                status: entry.list_status,
                progress: entry.progress == null ? null : String(entry.progress),
                text: null,
                media_id: entry.media.id,
                media_title: entry.media.title,
                media_cover: entry.media.cover_url,
                user_id: userId,
                user_name: "",
                user_avatar: null,
                like_count: 0,
                is_liked: false,
              })),
          );

    const groups = new Map<string, AniActivity[]>();

    for (const activity of filtered) {
      if (activity.created_at <= 0) continue;
      const label = groupLabel(activity.created_at, t, locale);

      if (!groups.has(label)) groups.set(label, []);
      groups.get(label)?.push(activity);
    }

    return groups;
  }, [data, includeFriends, lists, locale, statusFilter, userId, t]);

  const textItems = useMemo<AniActivity[]>(
    () => (data ?? []).filter((a) => a.activity_type !== "list"),
    [data],
  );

  if (isLoading) {
    return <TabLoader className="flex-1 p-6" />;
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 p-6">
        <span className="windows95-text text-destructive text-center">
          {t("anilist.activity.load.error", {
            error: String(error ?? t("anilist.activity.unknown.error")),
          })}
        </span>
        <Button onClick={() => refetch()} className="text-xs">
          {t("anilist.activity.retry")}
        </Button>
      </div>
    );
  }

  if (!data?.length && lists.every((l) => l.entries.length === 0)) {
    return <EmptyState icon={MessageSquare} title={t("anilist.activity.empty")} />;
  }

  return (
    <div className="flex flex-col gap-1">
      <renderParts.part1
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        t={t}
        friendIds={friendIds}
        includeFriends={includeFriends}
        setIncludeFriends={setIncludeFriends}
        textItems={textItems}
        onAnimeClick={onAnimeClick}
      />

      <renderParts.part2
        listItems={listItems}
        t={t}
        onAnimeClick={onAnimeClick}
        userId={userId}
        scoresByMedia={scoresByMedia}
      />
    </div>
  );
}

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  statusFilter,
  setStatusFilter,
  t,
  friendIds,
  includeFriends,
  setIncludeFriends,
  textItems,
  onAnimeClick,
}: {
  statusFilter: string;
  setStatusFilter: React.Dispatch<React.SetStateAction<string>>;
  t: ReturnType<typeof useI18n>["t"];
  friendIds: number[];
  includeFriends: boolean;
  setIncludeFriends: React.Dispatch<React.SetStateAction<boolean>>;
  textItems: import("@/types/anilist/anilist").AniActivity[];
  onAnimeClick: (id: number) => void;
}) {
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-1">
        {ACTIVITY_STATUS_FILTERS.map((f) => (
          <Button
            key={f.value}
            className={cn(
              "windows95-text px-1.5 py-0.5 text-xs",
              statusFilter === f.value
                ? "windows95-active-border bg-secondary text-title-text"
                : "windows95-border bg-field",
            )}
            variant="ghost"
            onClick={() => setStatusFilter(f.value)}
          >
            {t(f.key)}
          </Button>
        ))}
        {friendIds.length > 0 && (
          <label className="windows95-text ml-auto flex items-center gap-1 text-xs select-none">
            <Checkbox checked={includeFriends} onChange={setIncludeFriends} />
            {t("anilist.activity.include.friends")}
          </label>
        )}
      </div>

      {textItems.length > 0 && (
        <section className="mt-1 flex flex-col gap-0.5">
          <span className="windows95-text text-hint flex items-center gap-1 text-xs font-bold">
            <List className="size-3" /> {t("anilist.activity.notes")}
          </span>
          <div className="flex flex-col gap-0.5">
            {textItems.map((a) => (
              <FeedItem key={a.id} a={a} onAnimeClick={onAnimeClick} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function renderPart2({
  listItems,
  t,
  onAnimeClick,
  userId,
  scoresByMedia,
}: {
  listItems: Map<string, import("@/types/anilist/anilist").AniActivity[]>;
  t: ReturnType<typeof useI18n>["t"];
  onAnimeClick: (id: number) => void;
  userId: number;
  scoresByMedia: Map<number, number>;
}) {
  return listItems.size === 0 ? (
    <div className="flex items-center justify-center p-4">
      <span className="windows95-text text-hint text-xs">{t("anilist.activity.empty.status")}</span>
    </div>
  ) : (
    [...listItems.entries()].map(([label, items]) => (
      <section key={label} className="mt-1 flex flex-col gap-0.5">
        <span className="windows95-text text-hint flex items-center gap-1 text-xs font-bold">
          <CalendarDays className="size-3" /> {label}
        </span>
        <div className="flex flex-col gap-0.5">
          {items.map((a) => (
            <FeedItem
              key={a.id}
              a={a}
              onAnimeClick={onAnimeClick}
              score={a.user_id === userId ? (scoresByMedia.get(a.media_id ?? -1) ?? null) : null}
            />
          ))}
        </div>
      </section>
    ))
  );
}
