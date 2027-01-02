import { useSelector } from "@hullperse/hp_utils/react";
import { createContext, useContext } from "react";

import type { LibraryCopy, MangaStatus } from "@/api/manga.api";
import { mangaIndexKey } from "@/lib/manga/library.index.utils";
import type { HistoryEntry } from "@/types/manga/history";
import type {
  MangaHistoryIndex,
  MangaIndexSnapshot,
  MangaIndexStore,
  MangaIndexValue,
  MangaLibraryIndex,
} from "@/types/manga/library";
import type { MangaSource } from "@/types/manga/source";

export function createMangaIndexStore(initial: MangaIndexSnapshot): MangaIndexStore {
  let snapshot = initial;
  const listeners = new Set<() => void>();

  return {
    get: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    set: (next) => {
      if (Object.is(snapshot, next)) return;
      snapshot = next;

      for (const listener of listeners) listener();
    },
  };
}

export const MangaIndexContext = createContext<MangaIndexValue | null>(null);

function useMangaIndexValue(): MangaIndexValue {
  const value = useContext<MangaIndexValue | null>(MangaIndexContext);

  if (!value) throw new Error("Manga index provider is missing");

  return value;
}

function useSnapshotValue<T>(selector: (snapshot: MangaIndexSnapshot) => T): T {
  return useSelector(useMangaIndexValue().store, selector);
}

export function useMangaLibraryIndex(): MangaLibraryIndex {
  return useSnapshotValue((snapshot) => snapshot.library);
}

export function useMangaLibraryItems(): readonly LibraryCopy[] {
  return useSnapshotValue((snapshot) => snapshot.library.items);
}

export function useMangaLibraryReady(): boolean {
  return useSnapshotValue((snapshot) => snapshot.library.ready);
}

export function useMangaLibraryError(): Error | null {
  return useSnapshotValue((snapshot) => snapshot.library.error);
}

export function useMangaLibraryEntry(
  source: MangaSource,
  mangaId: string,
): LibraryCopy | undefined {
  return useSnapshotValue((snapshot) =>
    snapshot.library.itemByKey.get(mangaIndexKey(source, mangaId)),
  );
}

export function useMangaStatuses(): readonly MangaStatus[] {
  return useSnapshotValue((snapshot) => snapshot.library.statuses);
}

export function useMangaStatus(id: string | undefined): MangaStatus | undefined {
  return useSnapshotValue((snapshot) =>
    id === undefined ? undefined : snapshot.library.statusById.get(id),
  );
}

export function useMangaHistory(): MangaHistoryIndex {
  return useSnapshotValue((snapshot) => snapshot.history);
}

export function useMangaHistoryRows(): readonly HistoryEntry[] {
  return useSnapshotValue((snapshot) => snapshot.history.rows);
}

export function useMangaHistoryEntry(
  source: MangaSource,
  mangaId: string,
): HistoryEntry | undefined {
  return useSnapshotValue((snapshot) =>
    snapshot.history.byKey.get(mangaIndexKey(source, mangaId)),
  );
}

export function useEnsureMangaHistory(): () => void {
  return useMangaIndexValue().ensureHistory;
}

export function useRefetchLibrary(): () => Promise<unknown> {
  return useMangaIndexValue().refetchLibrary;
}

export function useRefetchHistory(): () => Promise<unknown> {
  return useMangaIndexValue().refetchHistory;
}
