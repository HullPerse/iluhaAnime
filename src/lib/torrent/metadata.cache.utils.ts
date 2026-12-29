import {
  PICKER_METADATA_CACHE_CAP,
  PICKER_METADATA_CACHE_TTL_MS,
} from "@/config/torrent/picker.config";
import type { CachedTorrentMeta } from "@/types/torrent/torrent";

export function getCachedMetadata(
  cache: ReadonlyMap<string, CachedTorrentMeta>,
  key: string,
  now = Date.now(),
): CachedTorrentMeta | null {
  const entry = cache.get(key);

  if (!entry) return null;
  if (now - entry.savedAt >= PICKER_METADATA_CACHE_TTL_MS) return null;

  return entry;
}

export function putCachedMetadata(
  cache: ReadonlyMap<string, CachedTorrentMeta>,
  key: string,
  entry: Omit<CachedTorrentMeta, "savedAt">,
  now = Date.now(),
): Map<string, CachedTorrentMeta> {
  const next = new Map<string, CachedTorrentMeta>();

  for (const [entryKey, value] of cache) {
    if (entryKey === key) continue;
    if (now - value.savedAt >= PICKER_METADATA_CACHE_TTL_MS) continue;
    next.set(entryKey, value);
  }
  next.set(key, { ...entry, savedAt: now });

  while (next.size > PICKER_METADATA_CACHE_CAP) {
    const oldest = next.keys().next().value;

    if (oldest === undefined) break;
    next.delete(oldest);
  }

  return next;
}
