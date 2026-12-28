import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { isError } from "@hullperse/hp_utils/is";

import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import type { AniListCollection, AniListEntry, AnilistRouteData } from "@/types/anilist/anilist";
import type { EntryListInfo } from "@/types/anilist/entries";
import type { EntryPatch, LiveEntryFields } from "@/types/anilist/progress.stepper";

export const STEPPER_SYNC_WAIT_MS = 600;
export const STEPPER_MAX_WAIT_MS = 4000;
export const STEPPER_SAVED_MS = 1500;

export function entryCacheKey(client: QueryClient, manga: boolean): QueryKey | null {
  if (!manga) return queryKeys.anilistData();
  const base = client.getQueryData<AnilistRouteData>(queryKeys.anilistData());
  const userId = base?.user?.id;

  if (userId === undefined) return null;

  return [...queryKeys.anilistData(), "MANGA", "lists", userId];
}

function findEntry(
  lists: readonly AniListCollection[] | undefined,
  mediaId: number,
): EntryListInfo | undefined {
  if (!lists) return undefined;

  for (const list of lists) {
    const found = list.entries.find((item) => item.media.id === mediaId);

    if (found) return found;
  }

  return undefined;
}

function patchEntryInLists(
  lists: readonly AniListCollection[],
  mediaId: number,
  patch: EntryPatch,
): AniListCollection[] | null {
  let changed = false;
  const nextLists = lists.map((list) => {
    const index = list.entries.findIndex((item) => item.media.id === mediaId);

    if (index === -1) return list;
    const previous = list.entries[index];

    if (!previous) return list;
    changed = true;
    const entries = list.entries.slice();
    const merged: AniListEntry = { ...previous, ...patch };
    entries[index] = merged;

    return { ...list, entries };
  });

  return changed ? nextLists : null;
}

export function readEntryFromCache(
  client: QueryClient,
  mediaId: number,
  manga: boolean,
): EntryListInfo | undefined {
  if (!manga) {
    const data = client.getQueryData<AnilistRouteData>(queryKeys.anilistData());

    return findEntry(data?.lists, mediaId);
  }

  const key = entryCacheKey(client, true);

  if (!key) return undefined;
  const lists = client.getQueryData<AniListCollection[]>(key);

  return findEntry(lists, mediaId);
}

export function patchEntry(
  client: QueryClient,
  mediaId: number,
  patch: EntryPatch,
  manga: boolean,
): void {
  if (!manga) {
    client.setQueryData<AnilistRouteData>(queryKeys.anilistData(), (old) => {
      if (!old) return old;
      const lists = patchEntryInLists(old.lists, mediaId, patch);

      return lists ? { ...old, lists } : old;
    });

    return;
  }

  const key = entryCacheKey(client, true);

  if (!key) return;
  client.setQueryData<AniListCollection[]>(key, (old) => {
    if (!old) return old;

    return patchEntryInLists(old, mediaId, patch) ?? old;
  });
}

export function readLiveFields(
  client: QueryClient,
  mediaId: number,
  fallback: LiveEntryFields,
  manga: boolean,
): LiveEntryFields {
  const found = readEntryFromCache(client, mediaId, manga);

  if (found) return { status: found.list_status, score: found.score, notes: found.notes };

  return fallback;
}

export function clampProgress(value: number, max: number | null): number {
  if (max != null) return Math.min(max, Math.max(0, value));

  return Math.max(0, value);
}

export function resolveSaveStatus(target: number, max: number | null, current: string): string {
  if (max != null && max > 0 && target >= max) return "COMPLETED";

  return current;
}

const REASON_MAX_CHARS = 300;

export function shortReason(error: unknown): string {
  const message = isError(error) ? error.message : String(error);

  if (message.length > REASON_MAX_CHARS) return `${message.slice(0, REASON_MAX_CHARS)}...`;

  return message;
}
