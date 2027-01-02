import type { TorrLifecycleFilter, TorrentSort } from "@/config/search/torrent.search.config";
import { sortTorrents } from "@/lib/torrent/sort.utils";
import { getTorrentLifecycle } from "@/lib/torrent/torrent.common.utils";
import type { TorrentInfo } from "@/types/torrent/torrent";
import type { TorrentOrderCache } from "@/types/torrent/view";

export function torrentOrderKey({
  torrents,
  lifecycleFilter,
  filterQuery,
  sortBy,
  sortAsc,
  torrentOrder,
}: {
  torrents: readonly TorrentInfo[];
  lifecycleFilter: TorrLifecycleFilter;
  filterQuery: string;
  sortBy: TorrentSort;
  sortAsc: boolean;
  torrentOrder: readonly number[];
}): string {
  const query = filterQuery.trim().toLowerCase();
  const includeName = query.length > 0 || sortBy === "name";
  const includeLifecycle = lifecycleFilter !== "all";
  const fields: (string | number | boolean)[] = [
    lifecycleFilter,
    query,
    sortBy,
    sortAsc,
    sortBy === "custom" ? torrentOrder.join(",") : "",
  ];

  for (const torrent of torrents) {
    fields.push(torrent.id);

    if (includeLifecycle) fields.push(torrent.state, torrent.finished);
    if (includeName) fields.push(torrent.name);
    if (sortBy === "size") fields.push(torrent.total_bytes);
    else if (sortBy === "progress") fields.push(torrent.progress);
    else if (sortBy === "speed") fields.push(torrent.download_speed);
    fields.push(Boolean(torrent.error), torrent.missing_files);
  }

  return JSON.stringify(fields);
}

const ORDER_CACHE_LIMIT = 8;
const orderCache = new Map<string, TorrentOrderCache>();

export function cachedTorrentOrder(
  key: string,
  create: () => TorrentOrderCache,
): TorrentOrderCache {
  const cached = orderCache.get(key);

  if (cached !== undefined) {
    orderCache.delete(key);
    orderCache.set(key, cached);

    return cached;
  }

  const next = create();

  orderCache.set(key, next);

  if (orderCache.size > ORDER_CACHE_LIMIT) {
    const oldest = orderCache.keys().next().value;

    if (oldest !== undefined) orderCache.delete(oldest);
  }

  return next;
}

export function buildTorrentOrder({
  torrents,
  lifecycleFilter,
  filterQuery,
  sortBy,
  sortAsc,
  torrentOrder,
  key,
}: {
  torrents: readonly TorrentInfo[];
  lifecycleFilter: TorrLifecycleFilter;
  filterQuery: string;
  sortBy: TorrentSort;
  sortAsc: boolean;
  torrentOrder: readonly number[];
  key: string;
}): TorrentOrderCache {
  const query = filterQuery.trim().toLowerCase();
  const lifecycle =
    lifecycleFilter === "all"
      ? torrents
      : torrents.filter((torrent) => getTorrentLifecycle(torrent.state, torrent.finished) === lifecycleFilter);
  const filtered =
    query.length === 0
      ? lifecycle
      : lifecycle.filter((torrent) => torrent.name.toLowerCase().includes(query));
  const sorted = sortTorrents(filtered, sortBy, sortAsc, torrentOrder);
  const ids: number[] = [];
  const problemIds: number[] = [];
  const queueRank = new Map<number, number>();
  const items: TorrentInfo[] = [];

  for (const torrent of sorted) {
    queueRank.set(torrent.id, ids.length);
    ids.push(torrent.id);
    items.push(torrent);
    if (torrent.error || torrent.missing_files) problemIds.push(torrent.id);
  }

  return { key, ids, problemIds, queueRank, items };
}
