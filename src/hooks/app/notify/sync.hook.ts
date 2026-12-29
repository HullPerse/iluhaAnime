import { useEffect } from "react";

import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { systemApi } from "@/api/system.api";
import { settingsAtoms, subscribeSettings } from "@/store/settings.store";

export function useNotifySync() {
  useEffect(() => {
    const sync = () => {
      const popupMode = settingsAtoms.notificationPopups.get();
      const notificationsEnabled = popupMode !== "off";
      const notifyOnComplete = settingsAtoms.notifyOnComplete.get();
      const notifyOnError = settingsAtoms.notifyOnError.get();
      const notifyTorrentHealth = settingsAtoms.notifyTorrentHealth.get();
      systemApi
        .setNotifOpts(notificationsEnabled, notifyOnComplete, notifyOnError, notifyTorrentHealth)
        .catch((error) => reportBackgroundError("notification-settings.sync", error));

      return { popupMode, notifyOnComplete, notifyOnError, notifyTorrentHealth };
    };

    let previous = sync();

    return subscribeSettings(() => {
      const current = {
        popupMode: settingsAtoms.notificationPopups.get(),
        notifyOnComplete: settingsAtoms.notifyOnComplete.get(),
        notifyOnError: settingsAtoms.notifyOnError.get(),
        notifyTorrentHealth: settingsAtoms.notifyTorrentHealth.get(),
      };

      const condition =
        current.popupMode !== previous.popupMode ||
        current.notifyOnComplete !== previous.notifyOnComplete ||
        current.notifyOnError !== previous.notifyOnError ||
        current.notifyTorrentHealth !== previous.notifyTorrentHealth;

      if (condition) {
        previous = sync();
      }
    });
  }, []);
}
