import { useCallback, useEffect, useRef, useState } from "react";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";

import { useI18n } from "@/hooks/i18n.hook";
import { useTauriEvent } from "@/hooks/tauri.event.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { createMatch } from "@hullperse/hp_utils/match";
import { invokeTyped } from "@/lib/core/system/invoke.utils";
import { addNotification } from "@/store/notification.store";
import { settingsAtoms } from "@/store/settings.store";
import type { UpscaleToolStatus } from "@/types/player/player";
import type { UpscaleTool } from "@/types/core/tool.status";

const getCheckCommand = createMatch<UpscaleTool>().exhaustive({
  rife: "check_rife",
  realcugan: "check_realcugan",
});

const getDownloadCommand = createMatch<UpscaleTool>().exhaustive({
  rife: "download_rife",
  realcugan: "download_realcugan",
});

const getDownloadErrorKey = createMatch<UpscaleTool>().exhaustive({
  rife: "player.rife.download.error",
  realcugan: "player.realcugan.download.error",
});

const getToolLabel = createMatch<UpscaleTool>().exhaustive({
  rife: "RIFE",
  realcugan: "RealCUGAN",
});

export function useUpscaleToolStatus(tool: UpscaleTool) {
  const { t } = useI18n();
  const [status, setStatus] = useState<UpscaleToolStatus>("checking");
  const [percent, setPercent] = useState<number | null>(null);
  const [dlError, setDlError] = useState<string | null>(null);
  const busyRef = useRef<boolean>(false);
  const aliveRef = useRef<boolean>(true);
  useEffect(
    () => () => {
      aliveRef.current = false;
    },
    [],
  );

  useEffect(() => {
    let alive = true;
    attempt(invokeTyped<boolean>(getCheckCommand(tool)))
      .then(([ok, err]) => {
        if (alive) setStatus(ok && !err ? "ok" : "missing");

        return null;
      })
      .catch((error: unknown) => reportBackgroundError("srchooksplayertoolStatus", error));

    return () => {
      alive = false;
    };
  }, [tool]);

  useEffect(() => {
    if (status !== "downloading") {
      setPercent(null);
    }
  }, [status]);

  useTauriEvent<{ downloaded: number; total: number; stage: string }>(
    `${tool}-download-progress`,
    (e) => {
      if (e.payload.stage === "done") {
        setPercent(null);
      } else if (e.payload.total > 0) {
        setPercent(Math.round((e.payload.downloaded / e.payload.total) * 100));
      }
    },
    { enabled: status === "downloading", errorTag: `${tool}.download` },
  );

  const download = useCallback<() => Promise<void>>(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setStatus("downloading");
    setDlError(null);
    const [, err] = await attempt(invokeTyped<string>(getDownloadCommand(tool)));

    if (err) {
      setDlError(t(getDownloadErrorKey(tool), { message: err.message }));
      setStatus("missing");
    } else {
      setStatus("ok");
    }

    if (!aliveRef.current && settingsAtoms.notifyModelDownloads.get()) {
      if (err) addNotification(t("notification.downloads.failed"), "error", getToolLabel(tool));
      else addNotification(t("notification.downloads.done"), "success", getToolLabel(tool));
    }

    busyRef.current = false;
  }, [t, tool]);

  return { status, percent, dlError, download };
}
