import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  getMangaHistory,
  getMangaLibrary,
  mangaHistoryAllKey,
  mangaLibraryAllKey,
} from "@/api/manga.api";
import { MangaIndexContext, createMangaIndexStore } from "@/hooks/manga/index.context";
import { buildHistoryIndex, buildLibraryIndex } from "@/lib/manga/library.index.utils";
import type {
  MangaHistoryIndex,
  MangaIndexSnapshot,
  MangaIndexStore,
  MangaIndexValue,
  MangaLibraryIndex,
} from "@/types/manga/library";

export function MangaIndexProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [historyRequested, setHistoryRequested] = useState<boolean>(false);
  const libraryQuery = useQuery({
    queryKey: mangaLibraryAllKey,
    queryFn: () => getMangaLibrary(true),
  });
  const historyQuery = useQuery({
    queryKey: mangaHistoryAllKey,
    queryFn: () => getMangaHistory(true),
    enabled: historyRequested,
  });
  const libraryIndex = useMemo<MangaLibraryIndex>(
    () =>
      buildLibraryIndex(
        libraryQuery.data,
        libraryQuery.isPending,
        libraryQuery.isSuccess,
        libraryQuery.error,
      ),
    [libraryQuery.data, libraryQuery.error, libraryQuery.isPending, libraryQuery.isSuccess],
  );
  const historyIndex = useMemo<MangaHistoryIndex>(
    () =>
      buildHistoryIndex(
        historyQuery.data,
        historyQuery.isPending,
        historyQuery.isSuccess,
        historyQuery.error,
      ),
    [historyQuery.data, historyQuery.error, historyQuery.isPending, historyQuery.isSuccess],
  );
  const snapshot = useMemo<MangaIndexSnapshot>(
    () => ({ library: libraryIndex, history: historyIndex }),
    [historyIndex, libraryIndex],
  );
  const [store] = useState<MangaIndexStore>(() => createMangaIndexStore(snapshot));
  useLayoutEffect(() => {
    store.set(snapshot);
  }, [snapshot, store]);
  const refetchLibrary = useCallback<() => Promise<unknown>>(
    () => client.refetchQueries({ queryKey: mangaLibraryAllKey }),
    [client],
  );
  const refetchHistory = useCallback<() => Promise<unknown>>(
    () => client.refetchQueries({ queryKey: mangaHistoryAllKey }),
    [client],
  );
  const ensureHistory = useCallback<() => void>(() => setHistoryRequested(true), []);
  const value = useMemo<MangaIndexValue>(
    () => ({ store, ensureHistory, refetchLibrary, refetchHistory }),
    [ensureHistory, refetchHistory, refetchLibrary, store],
  );

  return <MangaIndexContext.Provider value={value}>{children}</MangaIndexContext.Provider>;
}
