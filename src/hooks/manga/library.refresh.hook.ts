import { useQueryClient } from "@tanstack/react-query";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCallback, useEffect, useRef, useState } from "react";

import { mangaLibraryKey } from "@/api/manga.api";
import { useI18n } from "@/hooks/i18n.hook";
import { refreshMangaLibrary } from "@/lib/manga/library.refresh.utils";
import { publishRefresh } from "@/lib/manga/manga.notifications.utils";
import { addNotification } from "@/store/notification.store";
import type { LibraryRefreshProg, MangaRefreshEvent } from "@/types/manga/library";

export function useMangaRefresh(status: string, scope: string) {
  const client = useQueryClient();
  const { t } = useI18n();
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [progress, setProgress] = useState<LibraryRefreshProg | null>(null);
  const running = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [],
  );

  const cancel = useCallback<() => void>(() => {
    running.current?.abort();
    setProgress(null);
  }, []);

  const refresh = useCallback<() => Promise<void>>(async () => {
    if (running.current !== null) return;
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    setRefreshing(true);
    setProgress({ done: 0, total: 0, failed: 0, scope });
    const events: MangaRefreshEvent[] = [];

    try {
      const [result, error] = await attempt(
        refreshMangaLibrary({
          status,
          scope,
          signal,
          onProgress: (next) => {
            if (!signal.aborted) setProgress(next);
          },
          onNotification: (item, notification) => {
            events.push({ item, notification });
          },
        }),
      );

      if (!signal.aborted && error) reportBackgroundError("manga.refresh.manual.library", error);

      if (!signal.aborted && result) {
        const pollId = Date.now();
        publishRefresh(events, pollId);

        if (result.failed > 0) {
          addNotification(
            t("manga.library.refreshDoneTitle"),
            "warning",
            t("manga.library.refreshFailed", {
              done: result.done,
              total: result.total,
              failed: result.failed,
            }),
            `manga:refresh:manual:${pollId}`,
          );
        }
      }

      await client.invalidateQueries({ queryKey: mangaLibraryKey });
    } finally {
      running.current = null;
      setRefreshing(false);
      setProgress(null);
    }
  }, [client, scope, status, t]);

  return { refresh, refreshing, progress, cancel };
}
