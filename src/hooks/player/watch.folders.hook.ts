import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCell } from "@hullperse/hp_utils/react";
import { useEffect } from "react";

import { invokeTyped } from "@/lib/core/system/invoke.utils";
import { formatScanErrorDetail, showErrorOnce } from "@/lib/core/ui/notification.utils";
import { getWatcherDebounceMs } from "@/lib/core/watchers/delay.watcher.utils";
import { tr } from "@/lib/locale/i18n.utils";
import { settingsAtoms } from "@/store/settings.store";

let watcherUpdate = Promise.resolve();

function updateWatcher(update: () => Promise<void>): void {
  watcherUpdate = watcherUpdate.then(update).catch((error: unknown) => {
    reportBackgroundError("folders.watch", error);
  });
}

export function useWatchPlayerFolders(savedFolders: string[], torrentDirsKey: string): void {
  const delay = useCell(settingsAtoms.watcherDelay);

  useEffect(() => {
    const torrentDirs = torrentDirsKey ? torrentDirsKey.split("\n") : [];
    const folders = [...new Set([...savedFolders, ...torrentDirs])];

    if (folders.length === 0) return;
    let disposed = false;
    let started = false;

    updateWatcher(async () => {
      if (disposed) return;
      started = true;
      const [, error] = await attempt(
        invokeTyped("start_watching_folders", {
          folders,
          savedFolders,
          debounceMs: getWatcherDebounceMs(delay),
        }),
      );

      if (!error) return;
      reportBackgroundError("folders.watch.start", error);

      if (!disposed && settingsAtoms.notifyScanErrors.get()) {
        showErrorOnce("folders-scan", tr("notification.scan.failed"), formatScanErrorDetail(error));
      }
    });

    return () => {
      disposed = true;
      updateWatcher(async () => {
        if (started) await invokeTyped("stop_watching_folders");
      });
    };
  }, [delay, savedFolders, torrentDirsKey]);
}
