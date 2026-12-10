import { useQueryClient } from "@tanstack/react-query";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { useCallback, useEffect, useRef, useState } from "react";

import { mangaLibraryKey } from "@/api/manga.api";
import { refreshMangaLibrary, type LibraryRefreshProgress } from "@/lib/manga/libraryRefresh.utils";

export function useMangaLibraryRefresh() {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [progress, setProgress] = useState<LibraryRefreshProgress | null>(null);
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  const refresh = useCallback(async () => {
    if (running.current !== null) return;
    const controller = new AbortController();
    running.current = controller;
    setRefreshing(true);
    setProgress(null);

    try {
      await refreshMangaLibrary({ signal: controller.signal, onProgress: setProgress });
    } catch (error) {
      reportBackgroundError("manga.refresh.manual.library", error);
    } finally {
      running.current = null;
      setRefreshing(false);
      setProgress(null);
      await client.invalidateQueries({ queryKey: mangaLibraryKey });
    }
  }, [client]);

  return { refresh, refreshing, progress };
}
