import { useCallback, useEffect, useRef, useState } from "react";

import { TOAST_DEFAULTS } from "@/config/system/notifications.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import { openNotifTgt, showError } from "@/lib/core/ui/notification.utils";
import { markNotificationRead, notificationAtoms } from "@/store/notification.store";
import { settingsAtoms } from "@/store/settings.store";
import type { NotificationItem } from "@/types/core/notification";

import { ToastItem } from "@/components/shared/notification/toasts/toast.item.toasts";

function NotificationToasts() {
  const { t } = useI18n();
  const items = useCell(notificationAtoms.items);
  const popupMode = useCell(settingsAtoms.notificationPopups);
  const animateToasts = useCell(settingsAtoms.animateToasts);
  const inApp = popupMode === "inapp" || popupMode === "both";
  const [queue, setQueue] = useState<number[]>([]);
  const [closing, setClosing] = useState<Set<number>>(new Set());
  const seenRef = useRef<Set<number> | null>(null);

  if (seenRef.current === null) {
    seenRef.current = new Set(items.map((item) => item.id));
  }

  useEffect(() => {
    const seen = seenRef.current ?? new Set<number>();

    if (!inApp) {
      for (const item of items) seen.add(item.id);
      setQueue((prev) => (prev.length === 0 ? prev : []));
      setClosing((prev) => (prev.size === 0 ? prev : new Set()));

      return;
    }

    const fresh = items.filter((item) => !item.progress && !item.silent && !seen.has(item.id));

    for (const item of items) {
      if (!item.progress) seen.add(item.id);
    }

    setQueue((prev) => {
      const visible = new Set(items.filter((item) => !item.progress).map((item) => item.id));
      const kept = prev.filter((id) => visible.has(id));
      const keptIds = new Set(kept);
      const freshIds = fresh.map((item) => item.id).filter((id) => !keptIds.has(id));
      const next = [...freshIds, ...kept].slice(0, TOAST_DEFAULTS.maxVisible);

      return next.length === prev.length && next.every((id, index) => id === prev[index])
        ? prev
        : next;
    });
  }, [items, inApp]);

  const handleToastHidden = useCallback<(id: number) => void>((id: number) => {
    setQueue((prev) => prev.filter((queued) => queued !== id));
    setClosing((prev) => {
      const next = new Set(prev);
      next.delete(id);

      return next;
    });
  }, []);

  const handleBodyClick = useCallback<(item: NotificationItem) => void>(
    (item: NotificationItem) => {
      markNotificationRead(item.id);

      if (animateToasts) {
        setClosing((prev) => new Set(prev).add(item.id));
        scheduleTask("timeout", 150, () => {
          handleToastHidden(item.id);
        });
      } else {
        handleToastHidden(item.id);
      }

      const target = item.target;

      if (!target) return;
      (async () => {
        const result = await openNotifTgt(target);

        if (result === "tab-disabled") {
          showError(t("common.error"), t("anilist.details.link.invalid"));
        }
      })();
    },
    [animateToasts, handleToastHidden, t],
  );

  if (!inApp || queue.length === 0) return null;
  const byId = new Map(items.map((item): readonly [number, NotificationItem] => [item.id, item]));

  return (
    <div
      className="pointer-events-none fixed right-2 bottom-10 z-(--z-overlay) flex w-[340px] max-w-[92vw] flex-col gap-1"
      role="region"
      aria-label={t("notification.title")}
    >
      {queue.map((id) => {
        const item = byId.get(id);

        if (!item) return null;

        return (
          <ToastItem
            key={id}
            item={item}
            isClosing={closing.has(id)}
            onHide={handleToastHidden}
            onBodyClick={handleBodyClick}
            onHidden={handleToastHidden}
          />
        );
      })}
    </div>
  );
}

export default NotificationToasts;
