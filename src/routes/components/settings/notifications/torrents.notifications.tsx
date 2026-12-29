import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";

import { NotificationsHeader } from "@/routes/components/settings/notifications/header.notifications";
import NotifyRow from "@/routes/components/settings/notify.row.settings";

export function TorrentsNotifications({
  notifyTorrentHealth,
  notifyOnComplete,
  popupsOff,
  notifyOnError,
}: {
  notifyTorrentHealth: boolean;
  notifyOnComplete: boolean;
  popupsOff: boolean;
  notifyOnError: boolean;
}) {
  const { t } = useI18n();

  return (
    <section className="ui-panel" data-find-section="notifications.torrents">
      <NotificationsHeader
        titleKey="settings.notifications.group.torrents"
        sectionId="notifications.torrents"
      />
      <div className="flex flex-col gap-0.5 p-2">
        <NotifyRow
          label={t("settings.notifications.torrent.health")}
          field="notifyTorrentHealth"
          checked={notifyTorrentHealth}
          onChange={(v) => patchSettings({ notifyTorrentHealth: v })}
        />
        <NotifyRow
          label={t("settings.torrent.on.complete")}
          field="notifyOnComplete"
          checked={notifyOnComplete}
          disabled={popupsOff}
          onChange={(v) => patchSettings({ notifyOnComplete: v })}
        />
        <NotifyRow
          label={t("settings.torrent.on.error")}
          field="notifyOnError"
          checked={notifyOnError}
          disabled={popupsOff}
          onChange={(v) => patchSettings({ notifyOnError: v })}
        />
      </div>
    </section>
  );
}
