import type { LibraryCopy, MangaStatus, MangaLibrarySnapshot } from "@/types/manga/api";
import type { HistoryEntry } from "@/types/manga/history";
import type {
  MangaHistoryIndex,
  MangaIndexSnapshot,
  MangaLibraryIndex,
} from "@/types/manga/library";
import type { MangaSource } from "@/types/manga/source";

export function mangaIndexKey(source: MangaSource, mangaId: string): string {
  return `${source}:${mangaId}`;
}

const EMPTY_ITEMS: readonly LibraryCopy[] = [];
const EMPTY_STATUSES: readonly MangaStatus[] = [];
const EMPTY_HISTORY: readonly HistoryEntry[] = [];
const EMPTY_ITEM_MAP: ReadonlyMap<string, LibraryCopy> = new Map();
const EMPTY_STATUS_MAP: ReadonlyMap<string, MangaStatus> = new Map();
const EMPTY_HISTORY_MAP: ReadonlyMap<string, HistoryEntry> = new Map();

const itemMapCache = new WeakMap<readonly LibraryCopy[], ReadonlyMap<string, LibraryCopy>>();

export function libraryItemIndex(
  items: readonly LibraryCopy[] | undefined,
): ReadonlyMap<string, LibraryCopy> {
  if (!items || items.length === 0) return EMPTY_ITEM_MAP;
  const cached = itemMapCache.get(items);

  if (cached) return cached;
  const map = new Map<string, LibraryCopy>();

  for (const item of items) map.set(mangaIndexKey(item.source, item.mangaId), item);
  itemMapCache.set(items, map);

  return map;
}

const statusMapCache = new WeakMap<readonly MangaStatus[], ReadonlyMap<string, MangaStatus>>();

export function libraryStatusIndex(
  statuses: readonly MangaStatus[] | undefined,
): ReadonlyMap<string, MangaStatus> {
  if (!statuses || statuses.length === 0) return EMPTY_STATUS_MAP;
  const cached = statusMapCache.get(statuses);

  if (cached) return cached;
  const map = new Map<string, MangaStatus>();

  for (const status of statuses) map.set(status.id, status);
  statusMapCache.set(statuses, map);

  return map;
}

const historyMapCache = new WeakMap<readonly HistoryEntry[], ReadonlyMap<string, HistoryEntry>>();

export function historyEntryIndex(
  rows: readonly HistoryEntry[] | undefined,
): ReadonlyMap<string, HistoryEntry> {
  if (!rows || rows.length === 0) return EMPTY_HISTORY_MAP;
  const cached = historyMapCache.get(rows);

  if (cached) return cached;
  const map = new Map<string, HistoryEntry>();

  for (const row of rows) {
    const key = mangaIndexKey(row.source, row.mangaId);

    if (!map.has(key)) map.set(key, row);
  }
  historyMapCache.set(rows, map);

  return map;
}

export const EMPTY_LIBRARY_INDEX: MangaLibraryIndex = {
  pending: true,
  success: false,
  error: null,
  ready: false,
  items: EMPTY_ITEMS,
  itemByKey: EMPTY_ITEM_MAP,
  statuses: EMPTY_STATUSES,
  statusById: EMPTY_STATUS_MAP,
};

export const EMPTY_HISTORY_INDEX: MangaHistoryIndex = {
  pending: true,
  success: false,
  error: null,
  rows: EMPTY_HISTORY,
  byKey: EMPTY_HISTORY_MAP,
};

export const EMPTY_INDEX_SNAPSHOT: MangaIndexSnapshot = {
  library: EMPTY_LIBRARY_INDEX,
  history: EMPTY_HISTORY_INDEX,
};

export function buildLibraryIndex(
  data: MangaLibrarySnapshot | undefined,
  pending: boolean,
  success: boolean,
  error: Error | null,
): MangaLibraryIndex {
  if (!data) {
    if (error) return { ...EMPTY_LIBRARY_INDEX, pending, success, error };

    return pending ? EMPTY_LIBRARY_INDEX : { ...EMPTY_LIBRARY_INDEX, pending, success };
  }

  return {
    pending,
    success,
    error,
    ready: success,
    items: data.items,
    itemByKey: libraryItemIndex(data.items),
    statuses: data.statuses,
    statusById: libraryStatusIndex(data.statuses),
  };
}

export function buildHistoryIndex(
  data: readonly HistoryEntry[] | undefined,
  pending: boolean,
  success: boolean,
  error: Error | null,
): MangaHistoryIndex {
  if (!data) {
    if (error) return { ...EMPTY_HISTORY_INDEX, pending, success, error };

    return pending ? EMPTY_HISTORY_INDEX : { ...EMPTY_HISTORY_INDEX, pending, success };
  }

  return {
    pending,
    success,
    error,
    rows: data,
    byKey: historyEntryIndex(data),
  };
}
