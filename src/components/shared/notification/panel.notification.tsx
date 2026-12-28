import { cn } from "cn";
import { BellOff, CheckCheck, Download, Trash2 } from "lucide-react";
import { useMemo } from "react";

import { EmptyState } from "@/components/shared/state/empty.state";
import { Button } from "@/components/ui/button.component";
import {
  NOTIFICATION_FILTERS,
  NOTIFICATION_FILTER_KEYS,
} from "@/config/system/notifications.config";
import { useI18n } from "@/hooks/i18n.hook";
import { getVisNotifs } from "@/lib/core/ui/notification.utils";
import type { NotificationFilter, NotificationItem } from "@/types/core/notification";
import type { TorrentInfo } from "@/types/torrent/torrent";

import NotificationRow from "@/components/shared/notification/row.notification";
import ActiveTorrentItem from "@/components/shared/notification/torrent.item.notification";

function NotificationPanel({
  items,
  activeDownloads,
  filter,
  onFilterChange,
  unreadCount,
  onMarkAllRead,
  onClearAll,
  onMarkRead,
  onClear,
  onOpen,
}: {
  items: NotificationItem[];
  activeDownloads: TorrentInfo[];
  filter: NotificationFilter;
  onFilterChange: (filter: NotificationFilter) => void;
  unreadCount: number;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onMarkRead: (id: number) => void;
  onClear: (id: number) => void;
  onOpen: (item: NotificationItem) => void;
}) {
  const { t, locale } = useI18n();
  const visible = useMemo<NotificationItem[]>(() => getVisNotifs(items, filter), [items, filter]);

  return (
    <div
      className="windows95-border bg-field absolute top-full right-0 z-(--z-dialog) mt-1 w-100 max-w-[90vw]"
      role="region"
      aria-label={t("notification.title")}
    >
      <div className="bg-secondary border-muted text-title-text flex items-center justify-between border-b px-1 py-0.5">
        <span className="windows95-text text-xs font-bold">
          {t("notification.count", { count: items.length })}
        </span>
        <div className="flex gap-0.5">
          <Button
            size="icon"
            className="h-4 w-4"
            onClick={onMarkAllRead}
            hint={t("notification.mark.all.read")}
            disabled={unreadCount === 0 || filter === "downloads"}
          >
            <CheckCheck className="size-2.5" />
          </Button>
          <Button
            size="icon"
            className="h-4 w-4"
            onClick={onClearAll}
            hint={t("notification.clear.all")}
            disabled={items.length === 0 || filter === "downloads"}
          >
            <Trash2 className="size-2.5" />
          </Button>
        </div>
      </div>

      {(items.length > 0 || activeDownloads.length > 0 || filter === "downloads") && (
        <div className="border-muted/30 bg-primary/60 flex flex-wrap gap-0.5 border-b px-1 py-0.5">
          {NOTIFICATION_FILTERS.map((f) => (
            <Button
              variant="bare"
              size="none"
              key={f}
              onClick={() => onFilterChange(f)}
              title={t(NOTIFICATION_FILTER_KEYS[f])}
              aria-pressed={filter === f}
              className={cn(
                "windows95-text windows95-active-border px-1 py-px text-xs select-none hover:cursor-pointer",
                filter === f
                  ? "bg-secondary text-title-text"
                  : "bg-primary text-text hover:bg-surface",
              )}
            >
              {t(NOTIFICATION_FILTER_KEYS[f])}
            </Button>
          ))}
        </div>
      )}

      <div className="max-h-60 overflow-y-auto">
        {filter === "downloads" ? (
          activeDownloads.length === 0 ? (
            <EmptyState
              icon={Download}
              title={t("notification.downloads.empty")}
              className="px-3 py-4"
            />
          ) : (
            activeDownloads.map((torrent) => <ActiveTorrentItem key={torrent.id} item={torrent} />)
          )
        ) : (
          <>
            {visible.length === 0 && (
              <EmptyState
                icon={BellOff}
                title={
                  items.length === 0 ? t("notification.empty") : t("notification.filter.empty")
                }
                className="px-3 py-4"
              />
            )}
            {visible.map((item) => (
              <NotificationRow
                key={item.id}
                item={item}
                t={t}
                locale={locale}
                markRead={onMarkRead}
                clear={onClear}
                onOpen={onOpen}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

export default NotificationPanel;
