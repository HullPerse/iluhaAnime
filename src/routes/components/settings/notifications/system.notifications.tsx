import Select from "@/components/ui/select.component";
import {
  NOTIFICATION_POPUP_KEYS,
  NOTIFICATION_POPUP_MODES,
} from "@/config/system/notifications.config";
import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";
import type { NotificationPopupMode } from "@/types/ui/settings";

import { NotificationsHeader } from "@/routes/components/settings/notifications/header.notifications";

const handleChange: (v: NotificationPopupMode) => void = (v) => {
  if (NOTIFICATION_POPUP_MODES.includes(v)) {
    patchSettings({ notificationPopups: v });
  }
};

export function SystemNotifications({
  notificationPopups,
}: {
  notificationPopups: NotificationPopupMode;
}) {
  const { t } = useI18n();

  return (
    <section className="ui-panel" data-find-section="notifications.system">
      <NotificationsHeader
        titleKey="settings.notifications.system"
        sectionId="notifications.system"
      />
      <div className="flex flex-col gap-1 p-2">
        <label className="windows95-text text-text flex items-center gap-2 text-xs font-bold">
          <span className="shrink-0">{t("settings.notifications.popups")}</span>
          <Select
            value={notificationPopups}
            onChange={handleChange}
            options={NOTIFICATION_POPUP_MODES.map((mode) => ({
              value: mode,
              label: t(NOTIFICATION_POPUP_KEYS[mode]),
            }))}
            className="w-48"
          />
        </label>
      </div>
    </section>
  );
}
