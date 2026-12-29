import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";

import { NotificationsHeader } from "@/routes/components/settings/notifications/header.notifications";
import NotifyRow from "@/routes/components/settings/notify.row.settings";

const handlePatchSettings: (next: boolean) => void = (next) =>
  patchSettings({ mangaBackgroundRefresh: next });

export function MangaNotifications({
  mangaBgRefresh,
  notifyStatuses,
  mangaNotifyStatusSet,
  toggleNotifyStatus,
  statusesLoaded,
}: {
  mangaBgRefresh: boolean;
  notifyStatuses: { id: string; label: string; color: string }[];
  mangaNotifyStatusSet: Set<string>;
  toggleNotifyStatus: (id: string) => void;
  statusesLoaded: boolean;
}) {
  const { t } = useI18n();

  return (
    <section className="ui-panel" data-find-section="notifications.manga">
      <NotificationsHeader
        titleKey="settings.manga.notifications.title"
        sectionId="notifications.manga"
      />
      <div className="flex flex-col gap-0.5 p-2">
        <NotifyRow
          label={t("settings.manga.refresh")}
          checked={mangaBgRefresh}
          field="mangaBackgroundRefresh"
          onChange={handlePatchSettings}
        />
        <div className="mt-1 flex flex-col gap-0.5">
          <span className="windows95-text text-text text-xs font-bold">
            {t("settings.manga.notificationStatuses")}
          </span>
          {notifyStatuses.map((status) => (
            <NotifyRow
              key={status.id}
              label={status.label}
              checked={mangaNotifyStatusSet.has(status.id)}
              onChange={() => toggleNotifyStatus(status.id)}
            />
          ))}
          {statusesLoaded && notifyStatuses.length === 0 && (
            <span className="text-hint text-xs">{t("settings.manga.noStatuses")}</span>
          )}
        </div>
      </div>
    </section>
  );
}
