import { writeText } from "@tauri-apps/plugin-clipboard-manager";

import { torrentApi } from "@/api/torrent.api";
import { MAGNET_CACHE_CAP, MAGNET_CACHE_TTL_MS } from "@/config/torrent/picker.config";
import { invokeTyped } from "@/lib/core/system/invoke.utils";
import { tr } from "@/lib/locale/i18n.utils";
import { createLruCache, inflightFetch } from "@hullperse/hp_utils/lruCache";
import { attemptResult, err, ok } from "@hullperse/hp_utils/result";
import type { Result } from "@/types/core/result";
import { prepTorrDownload, prepareTorrFromBytes } from "@/store/download.store";
import { addNotification } from "@/store/notification.store";
import type { Anime } from "@/types/torrent/torrent";

const magnetInflight = new Map<string, Promise<Result<string>>>();
const magnetCache = createLruCache<string, { value: string; expiresAt: number }>(MAGNET_CACHE_CAP);

function readCachedMagnet(key: string): string | null {
  const entry = magnetCache.get(key);

  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    magnetCache.delete(key);

    return null;
  }

  return entry.value;
}

function rememberMagnet(key: string, value: string, now: number): void {
  magnetCache.set(key, { value, expiresAt: now + MAGNET_CACHE_TTL_MS });
}

function boundedMagnetState(
  prev: Record<string, string>,
  key: string,
  value: string,
): Record<string, string> {
  const next = { ...prev, [key]: value };
  const keys = Object.keys(next);

  if (keys.length <= MAGNET_CACHE_CAP) return next;
  const trimmed = { ...next };

  for (const oldKey of keys.slice(0, keys.length - MAGNET_CACHE_CAP)) {
    delete trimmed[oldKey];
  }

  return trimmed;
}

async function resolveMagnet(
  item: Anime,
  magnets: Record<string, string>,
  setMagnets: (fn: (prev: Record<string, string>) => Record<string, string>) => void,
  setLoadingMagnet: (fn: (prev: Record<string, boolean>) => Record<string, boolean>) => void,
): Promise<Result<string>> {
  const key = item.link;

  if (item.magnet) return ok(item.magnet);
  const cached = magnets[key] ?? readCachedMagnet(key);

  if (cached) return ok(cached);

  return inflightFetch(magnetInflight, key, async () => {
    setLoadingMagnet((prev) => ({ ...prev, [key]: true }));
    const fetched = await attemptResult(torrentApi.rutrackerGetMagnet(item.category));
    setLoadingMagnet((prev) => ({ ...prev, [key]: false }));

    if (!fetched.ok) {
      addNotification(tr("common.error"), "error", tr("magnet.error"));

      return fetched;
    }

    rememberMagnet(key, fetched.value, Date.now());
    setMagnets((prev) => boundedMagnetState(prev, key, fetched.value));

    return fetched;
  });
}

export async function copyMagnet(
  item: Anime,
  magnets: Record<string, string>,
  setMagnets: (fn: (prev: Record<string, string>) => Record<string, string>) => void,
  setLoadingMagnet: (fn: (prev: Record<string, boolean>) => Record<string, boolean>) => void,
) {
  const magnet = await resolveMagnet(item, magnets, setMagnets, setLoadingMagnet);

  if (magnet.ok) writeText(magnet.value);
}

export async function openMagnet(
  item: Anime,
  magnets: Record<string, string>,
  setMagnets: (fn: (prev: Record<string, string>) => Record<string, string>) => void,
  setLoadingMagnet: (fn: (prev: Record<string, boolean>) => Record<string, boolean>) => void,
) {
  const magnet = await resolveMagnet(item, magnets, setMagnets, setLoadingMagnet);

  if (!magnet.ok) return;
  const opened = await attemptResult(invokeTyped("open_magnet", { magnet: magnet.value }));

  if (!opened.ok) {
    addNotification(tr("common.error"), "error", tr("magnet.open.error"));
  }
}

async function fetchTorrentBytes(
  item: Anime,
  setLoadingMagnet: (fn: (prev: Record<string, boolean>) => Record<string, boolean>) => void,
  source?: string,
): Promise<Result<number[]>> {
  const key = item.link;
  setLoadingMagnet((prev) => ({ ...prev, [key]: true }));
  const remote = item.torrent.startsWith("http");
  const fetched = await attemptResult(
    remote
      ? torrentApi.fetchTorrentBytes(item.torrent, source)
      : torrentApi.rutrackerGetBytes(item.category),
  );
  setLoadingMagnet((prev) => ({ ...prev, [key]: false }));

  if (!fetched.ok) return fetched;

  return fetched.value.length === 0 ? err("torrent source returned no bytes") : fetched;
}

export async function downloadMagnet(
  item: Anime,
  magnets: Record<string, string>,
  setMagnets: (fn: (prev: Record<string, string>) => Record<string, string>) => void,
  setLoadingMagnet: (fn: (prev: Record<string, boolean>) => Record<string, boolean>) => void,
  source?: string,
) {
  const bytes = await fetchTorrentBytes(item, setLoadingMagnet, source);

  if (bytes.ok) {
    await prepareTorrFromBytes(bytes.value, {
      seeders: item.seeders,
      origin: source ? { source, url: item.link } : undefined,
    });

    return;
  }

  const magnet = await resolveMagnet(item, magnets, setMagnets, setLoadingMagnet);

  if (magnet.ok) {
    await prepTorrDownload(magnet.value, {
      seeders: item.seeders,
      origin: source ? { source, url: item.link } : undefined,
    });
  }
}
