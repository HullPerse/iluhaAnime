import { useQueryClient } from "@tanstack/react-query";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCallback, useEffect, useRef, useState } from "react";

import { mangaLibraryKey } from "@/api/manga.api";
import { useI18n } from "@/hooks/i18n.hook";
import { refreshMangaLibrary, type LibraryRefreshProgress } from "@/lib/manga/libraryRefresh.utils";
import { mangaRefreshNotices, type MangaRefreshEvent } from "@/lib/manga/mangaNotifications.utils";
import { addNotification } from "@/store/notification.store";
import { settingsAtoms } from "@/store/settings.store";

export function useMangaLibraryRefresh(status: string, scope: string) {
  const client = useQueryClient();
  const { t } = useI18n();
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [progress, setProgress] = useState<LibraryRefreshProgress | null>(null);
  const running = useRef<AbortController | null>(null);
  const runIdRef = useRef<number>(0);

  useEffect(
    () => () => {
      runIdRef.current += 1;
      running.current?.abort();
      running.current = null;
    },
    []
  );

  const cancel = useCallback(() => {
    runIdRef.current += 1;
    running.current?.abort();
    setProgress(null);
  }, []);

  const refresh = useCallback(async () => {
    if (running.current !== null) return;
    const runId = ++runIdRef.current;
    const controller = new AbortController();
    running.current = controller;
    setRefreshing(true);
    setProgress({ done: 0, total: 0, failed: 0, scope });
    const events: MangaRefreshEvent[] = [];

    try {
      const result = await refreshMangaLibrary({
        status,
        scope,
        signal: controller.signal,
        onProgress: (next) => {
          if (runIdRef.current === runId) setProgress(next);
        },
        onNotification: (item, notification) => {
          events.push({ item, notification });
        },
      });

      if (runIdRef.current !== runId) return;
      const pollId = Date.now();

      for (const notice of mangaRefreshNotices(
        events,
        settingsAtoms.mangaNotifyStatuses.get(),
        pollId
      )) {
        addNotification(notice.title, "info", notice.message, notice.eventKey);
      }

      if (result.failed > 0) {
        addNotification(
          t("manga.library.refreshDoneTitle"),
          "warning",
          t("manga.library.refreshFailed", {
            done: result.done,
            total: result.total,
            failed: result.failed,
          }),
          `manga:refresh:manual:${pollId}`
        );
      }
    } catch (error) {
      if (runIdRef.current === runId) reportBackgroundError("manga.refresh.manual.library", error);
    } finally {
      if (running.current === controller) running.current = null;
      setRefreshing(false);
      setProgress(null);
      await client.invalidateQueries({ queryKey: mangaLibraryKey });
    }
  }, [client, scope, status, t]);

  return { refresh, refreshing, progress, cancel };
}
