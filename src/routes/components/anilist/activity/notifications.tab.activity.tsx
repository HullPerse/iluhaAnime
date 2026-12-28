import { useEffect, useMemo } from "react";

import { BellOff } from "lucide-react";

import { anilistApi } from "@/api/anilist.api";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { anilistNotifsAtoms, markSiteNotifsRead } from "@/store/anilist.store";

import { NotificationRow } from "./notifications/row.notifications";

export function NotificationsTab({ onAnimeClick }: { onAnimeClick: (id: number) => void }) {
  const { t } = useI18n();
  const readIds = useCell(anilistNotifsAtoms.readNotificationIds);
  const { data, isLoading, isError, refetch } = useAppQuery("slow", {
    queryKey: queryKeys.siteNotifications(),
    queryFn: () => anilistApi.getSiteNotifications(),
    retry: false,
    placeholderData: (previous) => previous,
  });
  const items = useMemo<import("@/types/anilist/anilist").AniSiteNotification[]>(
    () => data ?? [],
    [data],
  );
  const itemIds = useMemo<number[]>(() => items.map((item) => item.id), [items]);
  useEffect(() => {
    if (itemIds.length > 0) markSiteNotifsRead(itemIds);
  }, [itemIds]);

  if (isLoading && items.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <SmallLoader size={5} />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 p-6">
        <span className="windows95-text text-destructive text-center text-xs">
          {t("anilist.notifications.load.error")}
        </span>
        <Button onClick={() => refetch()} className="text-xs">
          {t("anilist.activity.retry")}
        </Button>
      </div>
    );
  }

  if (items.length === 0) {
    return <EmptyState icon={BellOff} title={t("anilist.notifications.empty")} />;
  }

  const read = new Set(readIds);

  return (
    <div className="flex flex-col gap-1 p-1">
      {items.map((item) => (
        <NotificationRow
          key={item.id}
          item={item}
          unread={!read.has(item.id)}
          onAnimeClick={onAnimeClick}
        />
      ))}
    </div>
  );
}
