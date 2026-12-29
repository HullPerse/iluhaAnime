import { getCurrentWindow } from "@tauri-apps/api/window";

import { attemptSequence, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { isOneOf } from "@hullperse/hp_utils/is";
import { TOAST_ACTIVATED_EVENT } from "@/config/system/notifications.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useTauriEvent } from "@/hooks/tauri.event.hook";
import { openNotifTgt, resolveNotifText, showError } from "@/lib/core/ui/notification.utils";
import { addNotification } from "@/store/notification.store";
import type {
  NotificationTarget,
  NotificationType,
  ShowNotifData,
} from "@/types/core/notification";

const NOTIFICATION_TYPES = new Set<NotificationType>(["info", "success", "warning", "error"]);

export function useNotifyEvents({ t }: { t: ReturnType<typeof useI18n>["t"] }) {
  useTauriEvent<ShowNotifData>(
    "show-notification",
    (event) => {
      const type: NotificationType = isOneOf(event.payload.type, NOTIFICATION_TYPES)
        ? event.payload.type
        : "info";
      const { title, body } = resolveNotifText(event.payload);
      addNotification(title, type, body, event.payload.eventKey, { target: event.payload.action });
    },
    { errorTag: "notifications" },
  );

  const openTarget = async (target: NotificationTarget) => {
    const result = await openNotifTgt(target);

    if (result === "tab-disabled") {
      showError(t("common.error"), t("anilist.details.link.invalid"));

      return;
    }

    if (result !== "opened") return;
    const appWindow = getCurrentWindow();
    const error = await attemptSequence([
      () => appWindow.show(),
      () => appWindow.unminimize(),
      () => appWindow.setFocus(),
    ]);

    if (error) reportBackgroundError("notification.activation.focus", error);
  };

  useTauriEvent<NotificationTarget>(
    TOAST_ACTIVATED_EVENT,
    (event) => {
      openTarget(event.payload);
    },
    { errorTag: "notification.activation" },
  );
}
