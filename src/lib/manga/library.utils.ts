import { normalizeSearchText } from "@hullperse/hp_utils/normalize";

import type { LibraryCopy } from "@/api/manga.api";
import type { LibrarySortKey, MangaLibraryView } from "@/types/manga/library";

export function mangaReadProgress(item: Pick<LibraryCopy, "read" | "unread">) {
  const total = item.read + item.unread;

  return total > 0 ? item.read / total : 0;
}

export const compareItems = {
  progress: (a: LibraryCopy, b: LibraryCopy) => mangaReadProgress(a) - mangaReadProgress(b),
  lastRead: (a: LibraryCopy, b: LibraryCopy) => (a.lastReadAt ?? 0) - (b.lastReadAt ?? 0),
  updated: (a: LibraryCopy, b: LibraryCopy) => a.updatedAt - b.updatedAt,
  title: (a: LibraryCopy, b: LibraryCopy) => a.title.localeCompare(b.title, "ru"),
  chapters: (a: LibraryCopy, b: LibraryCopy) => a.read + a.unread - b.read - b.unread,
};

const EMPTY_LIBRARY: readonly LibraryCopy[] = [];
const normalizedTitles = new WeakMap<LibraryCopy, string>();

function normalizedTitle(item: LibraryCopy): string {
  const cached = normalizedTitles.get(item);

  if (cached !== undefined) return cached;
  const value = normalizeSearchText(item.title);
  normalizedTitles.set(item, value);

  return value;
}

function sortLibraryItems(
  items: readonly LibraryCopy[],
  key: LibrarySortKey,
  dir: "asc" | "desc",
): readonly LibraryCopy[] {
  if (items.length === 0) return EMPTY_LIBRARY;
  const compare = compareItems[key];
  const direction = dir === "asc" ? 1 : -1;

  return [...items].sort(
    (a, b) =>
      Number(Boolean(b.favourite)) - Number(Boolean(a.favourite)) || direction * compare(a, b),
  );
}

export function deriveLibraryView(
  items: readonly LibraryCopy[] | undefined,
  active: string,
  normalizedSearch: string,
  sortKey: LibrarySortKey,
  sortDir: "asc" | "desc",
): MangaLibraryView {
  if (!items) {
    return { available: EMPTY_LIBRARY, matching: EMPTY_LIBRARY, items: EMPTY_LIBRARY };
  }

  if (active === "" && normalizedSearch === "") {
    return { available: items, matching: items, items: sortLibraryItems(items, sortKey, sortDir) };
  }

  const available: LibraryCopy[] = [];
  const matching: LibraryCopy[] = [];
  const filtered: LibraryCopy[] = [];

  for (const item of items) {
    const statusMatch = active === "" || item.status === active;
    const searchMatch =
      normalizedSearch === "" || normalizedTitle(item).includes(normalizedSearch);

    if (statusMatch) available.push(item);
    if (searchMatch) matching.push(item);
    if (statusMatch && searchMatch) filtered.push(item);
  }

  return {
    available: active === "" ? items : available,
    matching: normalizedSearch === "" ? items : matching,
    items: sortLibraryItems(filtered, sortKey, sortDir),
  };
}
