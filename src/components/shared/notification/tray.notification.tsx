import { Bell, BellDot } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button.component";
import { NO_TORRENTS } from "@/config/system/common.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useTorrents } from "@/hooks/torrent/queries.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { isCurrentDownload } from "@/lib/torrent/torrent.common.utils";
import { openNotifTgt, showError } from "@/lib/core/ui/notification.utils";
import {
  clearAllNotifications as clearAll,
  clearNotification as clear,
  markAllNotifsRead as markAllRead,
  markNotificationRead as markRead,
  notificationAtoms,
} from "@/store/notification.store";
import type { NotificationFilter, NotificationItem } from "@/types/core/notification";

import NotificationPanel from "@/components/shared/notification/panel.notification";

function announcementText(item: NotificationItem | null | undefined): string {
  if (!item) return "";

  if (!item.message) return item.title;

  return `${item.title}. ${item.message}`;
}

function NotificationTray() {
  const items = useCell(notificationAtoms.items);
  const panelItems = useMemo<NotificationItem[]>(
    () => items.filter((item) => !item.popupOnly),
    [items],
  );
  const unreadCount = useCell(notificationAtoms.unreadCount);
  const [open, setOpen] = useState<boolean>(false);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const ref = useRef<HTMLDivElement>(null);

  const { data: torrents = NO_TORRENTS } = useTorrents(open);
  const activeDownloads = useMemo<import("@/types/torrent/torrent").TorrentInfo[]>(
    () => torrents.filter(isCurrentDownload),
    [torrents],
  );
  const { t } = useI18n();
  const latest = panelItems[0];

  const handleOpen = useCallback<(item: NotificationItem) => Promise<void>>(
    async (item: NotificationItem) => {
      if (!item.target) return;
      const result = await openNotifTgt(item.target);

      if (result === "tab-disabled") {
        showError(t("common.error"), t("anilist.details.link.invalid"));

        return;
      }

      if (result === "opened") setOpen(false);
    },
    [t],
  );

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };

    if (open) document.addEventListener("mousedown", handler);

    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const handleSetOpen = useCallback<() => void>(() => setOpen((v) => !v), [setOpen]);

  return (
    <div ref={ref} className="relative">
      <div
        className="sr-only"
        role={latest?.type === "error" ? "alert" : "status"}
        aria-live={latest?.type === "error" ? "assertive" : "polite"}
      >
        {announcementText(latest)}
      </div>
      <Button
        size="icon"
        className="relative h-5 w-5"
        onClick={handleSetOpen}
        hint={t("notification.title")}
        aria-expanded={open}
      >
        {unreadCount > 0 ? (
          <>
            <BellDot className="size-3" />
            <span className="bg-destructive absolute -top-1 -right-1 flex size-3.5 items-center justify-center text-xs text-white">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          </>
        ) : (
          <Bell className="size-3" />
        )}
      </Button>

      {open && (
        <NotificationPanel
          items={panelItems}
          activeDownloads={activeDownloads}
          filter={filter}
          onFilterChange={setFilter}
          unreadCount={unreadCount}
          onMarkAllRead={markAllRead}
          onClearAll={clearAll}
          onMarkRead={markRead}
          onClear={clear}
          onOpen={handleOpen}
        />
      )}
    </div>
  );
}

export default NotificationTray;
