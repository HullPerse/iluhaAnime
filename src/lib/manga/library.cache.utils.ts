import { attempt } from "@hullperse/hp_utils/attempt";
import type { QueryClient } from "@tanstack/react-query";

import { getMangaReads, mangaLibraryKey, mangaReadKeys } from "@/api/manga.api";
import type { MangaLibrarySnapshot, MangaDetails, LibraryCopy } from "@/types/manga/api";

function updateLibraryItem(
  client: QueryClient,
  source: LibraryCopy["source"],
  mangaId: string,
  update: (item: LibraryCopy) => LibraryCopy,
): boolean {
  let matched = false;

  client.setQueriesData<MangaLibrarySnapshot>({ queryKey: mangaLibraryKey }, (current) => {
    if (!current) return current;
    const index = current.items.findIndex(
      (item) => item.source === source && item.mangaId === mangaId,
    );

    if (index < 0) return current;
    const item = current.items[index];

    if (!item) return current;
    const next = update(item);

    if (next === item) return current;
    const items = current.items.slice();
    items[index] = next;
    matched = true;

    return { ...current, items };
  });

  return matched;
}

function findLibraryItem(
  client: QueryClient,
  source: LibraryCopy["source"],
  mangaId: string,
): LibraryCopy | undefined {
  for (const [, snapshot] of client.getQueriesData<MangaLibrarySnapshot>({ queryKey: mangaLibraryKey })) {
    const item = snapshot?.items.find(
      (entry) => entry.source === source && entry.mangaId === mangaId,
    );

    if (item) return item;
  }

  return undefined;
}

function unlockedChapterKeys(details: MangaDetails): readonly string[] {
  const keys = new Set<string>();

  for (const chapter of details.chapters) {
    if (!chapter.locked) keys.add(chapter.key);
  }

  return [...keys];
}

function applyDetails(
  item: LibraryCopy,
  details: MangaDetails,
  reads: readonly string[] | undefined,
): LibraryCopy {
  const cover = details.title.cover ?? item.cover;

  if (!reads) {
    const unread = unlockedChapterKeys(details).length;

    if (cover === item.cover && item.read === 0 && unread === item.unread) return item;

    return { ...item, cover, read: 0, unread };
  }

  const readSet = new Set(reads);
  let unread = 0;

  for (const key of unlockedChapterKeys(details)) {
    if (!readSet.has(key)) unread += 1;
  }
  const read = reads.length;

  if (cover === item.cover && read === item.read && unread === item.unread) return item;

  return { ...item, cover, read, unread };
}

export function patchMangaLibraryRead(
  client: QueryClient,
  source: LibraryCopy["source"],
  mangaId: string,
  readKeys: readonly string[],
): boolean {
  const read = readKeys.length;

  return updateLibraryItem(client, source, mangaId, (item) => {
    const unread = Math.max(0, item.unread + item.read - read);

    if (read === item.read && unread === item.unread) return item;

    return { ...item, read, unread };
  });
}

export function patchLibraryDetails(
  client: QueryClient,
  source: LibraryCopy["source"],
  mangaId: string,
  details: MangaDetails,
): void {
  const target = findLibraryItem(client, source, mangaId);

  if (!target) return;
  const readKey = mangaReadKeys(source, mangaId);
  const reads = client.getQueryData<string[]>(readKey);

  if (reads) {
    updateLibraryItem(client, source, mangaId, (item) => applyDetails(item, details, reads));

    return;
  }

  if (target.read === 0) {
    updateLibraryItem(client, source, mangaId, (item) => applyDetails(item, details, undefined));

    return;
  }

  updateLibraryItem(client, source, mangaId, (item) => {
    const cover = details.title.cover ?? item.cover;

    if (cover === item.cover) return item;

    return { ...item, cover };
  });
  void (async () => {
    const [loaded, error] = await attempt(
      client.fetchQuery({
        queryKey: readKey,
        queryFn: () => getMangaReads(source, mangaId),
        staleTime: 5 * 60_000,
      }),
    );

    if (error !== null || !loaded) return;
    client.setQueryData(readKey, loaded);
    updateLibraryItem(client, source, mangaId, (item) => applyDetails(item, details, loaded));
  })();
}

export async function recordLibraryReadKeys(
  client: QueryClient,
  source: LibraryCopy["source"],
  mangaId: string,
  keys: readonly string[],
): Promise<void> {
  if (keys.length === 0) return;
  const readKey = mangaReadKeys(source, mangaId);
  let reads = client.getQueryData<string[]>(readKey);

  if (!reads) {
    const [loaded, error] = await attempt(
      client.fetchQuery({
        queryKey: readKey,
        queryFn: () => getMangaReads(source, mangaId),
        staleTime: 5 * 60_000,
      }),
    );

    if (error !== null || !loaded) return;
    reads = loaded;
  }

  const merged = [...reads];
  const seen = new Set(reads);

  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(key);
  }

  if (merged.length !== reads.length) client.setQueryData(readKey, merged);

  patchMangaLibraryRead(client, source, mangaId, merged);
}
