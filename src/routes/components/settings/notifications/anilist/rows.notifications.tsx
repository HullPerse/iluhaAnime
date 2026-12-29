import Select from "@/components/ui/select.component";
import { POLL_INTERVALS_MIN } from "@/config/system/notifications.config";
import { useI18n } from "@/hooks/i18n.hook";
import { patchSettings } from "@/store/settings.store";

import NotifyRow from "@/routes/components/settings/notify.row.settings";

const handleNotifyRowChange: (v: boolean) => void = (v) =>
  patchSettings({ anilistReleaseNotifications: v });
const handleSelectChange: (v: string) => void = (v) =>
  patchSettings({ anilistPollIntervalMin: Number(v) });

export function AnilistNotifyRows({
  anilistReleases,
  notifyNewEpisodes,
  anilistOff,
  notifyStatusChanges,
  notifyMediaStatus,
  notifySubReplies,
  notifyMediaMerge,
  notifySequel,
  anilistPollIntvMin,
}: {
  anilistReleases: boolean;
  notifyNewEpisodes: boolean;
  anilistOff: boolean;
  notifyStatusChanges: boolean;
  notifyMediaStatus: boolean;
  notifySubReplies: boolean;
  notifyMediaMerge: boolean;
  notifySequel: boolean;
  anilistPollIntvMin: number;
}) {
  const { t } = useI18n();

  return (
    <>
      <NotifyRow
        label={t("settings.anilist.release.notifications")}
        field="anilistReleaseNotifications"
        checked={anilistReleases}
        onChange={handleNotifyRowChange}
      />
      <NotifyRow
        label={t("settings.notifications.episodes")}
        field="notifyNewEpisodes"
        checked={notifyNewEpisodes}
        disabled={anilistOff}
        onChange={(v) => patchSettings({ notifyNewEpisodes: v })}
      />
      <NotifyRow
        label={t("settings.notifications.statuses")}
        field="notifyStatusChanges"
        checked={notifyStatusChanges}
        disabled={anilistOff}
        onChange={(v) => patchSettings({ notifyStatusChanges: v })}
      />
      <NotifyRow
        label={t("settings.notifications.media.status")}
        field="notifyMediaStatus"
        checked={notifyMediaStatus}
        disabled={anilistOff}
        onChange={(v) => patchSettings({ notifyMediaStatus: v })}
      />
      <NotifyRow
        label={t("settings.notifications.subscribed")}
        field="notifySubscribedReplies"
        checked={notifySubReplies}
        disabled={anilistOff}
        onChange={(v) => patchSettings({ notifySubscribedReplies: v })}
      />
      <NotifyRow
        label={t("settings.notifications.merge")}
        field="notifyMediaMerge"
        checked={notifyMediaMerge}
        disabled={anilistOff}
        onChange={(v) => patchSettings({ notifyMediaMerge: v })}
      />
      <NotifyRow
        label={t("settings.notifications.sequel")}
        field="notifySequel"
        checked={notifySequel}
        disabled={anilistOff}
        onChange={(v) => patchSettings({ notifySequel: v })}
      />
      <div className="mt-1 flex items-center gap-2">
        <span className="windows95-text text-text text-xs font-bold">
          {t("settings.notifications.interval")}
        </span>
        <Select
          value={String(anilistPollIntvMin)}
          disabled={anilistOff}
          onChange={handleSelectChange}
          options={POLL_INTERVALS_MIN.map((m) => ({
            value: String(m),
            label: `${m} ${t("settings.notifications.interval.min")}`,
          }))}
          className="w-32"
        />
      </div>
    </>
  );
}
