import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";

import { NotificationsHeader } from "@/routes/components/settings/notifications/header.notifications";
import NotifyRow from "@/routes/components/settings/notify.row.settings";

export function AppNotifications({ notifyScanErrors }: { notifyScanErrors: boolean }) {
  const { t } = useI18n();

  return (
    <section className="ui-panel" data-find-section="notifications.app">
      <NotificationsHeader
        titleKey="settings.notifications.group.app"
        sectionId="notifications.app"
      />
      <div className="flex flex-col gap-0.5 p-2">
        <NotifyRow
          label={t("settings.notifications.scan")}
          field="notifyScanErrors"
          checked={notifyScanErrors}
          onChange={(v) => patchSettings({ notifyScanErrors: v })}
        />
      </div>
    </section>
  );
}
