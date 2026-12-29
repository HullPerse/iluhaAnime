import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";

import { NotificationsHeader } from "@/routes/components/settings/notifications/header.notifications";
import NotifyRow from "@/routes/components/settings/notify.row.settings";

export function TasksNotifications({
  notifyUpscaleDone,
  notifyModelDownloads,
  notifyBackup,
}: {
  notifyUpscaleDone: boolean;
  notifyModelDownloads: boolean;
  notifyBackup: boolean;
}) {
  const { t } = useI18n();

  return (
    <section className="ui-panel" data-find-section="notifications.tasks">
      <NotificationsHeader
        titleKey="settings.notifications.group.tasks"
        sectionId="notifications.tasks"
      />
      <div className="flex flex-col gap-0.5 p-2">
        <NotifyRow
          label={t("settings.notifications.upscale")}
          field="notifyUpscaleDone"
          checked={notifyUpscaleDone}
          onChange={(v) => patchSettings({ notifyUpscaleDone: v })}
        />
        <NotifyRow
          label={t("settings.notifications.models")}
          field="notifyModelDownloads"
          checked={notifyModelDownloads}
          onChange={(v) => patchSettings({ notifyModelDownloads: v })}
        />
        <NotifyRow
          label={t("settings.notifications.backup")}
          field="notifyBackup"
          checked={notifyBackup}
          onChange={(v) => patchSettings({ notifyBackup: v })}
        />
      </div>
    </section>
  );
}
