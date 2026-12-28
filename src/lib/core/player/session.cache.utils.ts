import type { TimedEntry } from "@/types/core/session.cache";
import { streamApi } from "@/api/stream.api";
import { buildVariantId } from "@/lib/player/stream.helpers.utils";
import { isNativeVariant } from "@/lib/player/stream.prefs.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { createLruCache, inflightFetch } from "@hullperse/hp_utils/lruCache";
import { DEFAULT_STREAM_SOURCE } from "@/config/player/stream.sources.config";
import type { StreamSourceId, StreamingEpisode, StreamVariant } from "@/types/player/stream";
import type { StreamSource } from "@/types/player/video.player";

const TTL_MS = 5 * 60_000;
const CAPACITY = 64;

function createTimedLoader<V>() {
  const cache = createLruCache<string, TimedEntry<V>>(CAPACITY);
  const inflight = new Map<string, Promise<V>>();

  return (key: string, load: () => Promise<V>, refresh = false): Promise<V> => {
    const refreshKey = `refresh:${key}`;
    const refreshing = inflight.get(refreshKey);

    if (refreshing) return refreshing;
    const hit = cache.get(key);

    if (!refresh && hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit.value);

    const pending = inflight.get(key);

    if (refresh) cache.delete(key);

    return inflightFetch(inflight, refresh ? refreshKey : key, async () => {
      if (refresh && pending) await attempt(pending);
      const value = await load();
      cache.set(key, { value, at: Date.now() });

      return value;
    });
  };
}

const catalogLoader = createTimedLoader<StreamingEpisode[]>();
const variantLoader = createTimedLoader<StreamVariant[]>();
const sourceLoader = createTimedLoader<StreamSource[]>();

export function loadEpisodes(
  animeId: string,
  source: StreamSourceId = DEFAULT_STREAM_SOURCE,
): Promise<StreamingEpisode[]> {
  return catalogLoader(`episodes:${source}:${animeId}`, () => streamApi.episodes(animeId, source));
}

export function loadPlayers(
  episodeId: string,
  source: StreamSourceId = DEFAULT_STREAM_SOURCE,
): Promise<StreamVariant[]> {
  return variantLoader(`players:${source}:${episodeId}`, () =>
    streamApi.players(episodeId, source),
  );
}

export function loadSources(
  episodeId: string,
  variantId: string,
  source: StreamSourceId = DEFAULT_STREAM_SOURCE,
  refresh = false,
): Promise<StreamSource[]> {
  return sourceLoader(
    `sources:${source}:${episodeId}:${variantId}`,
    () =>
      streamApi.streamSources(
        { episodeId, variantId, ...(refresh ? { refresh: true } : {}) },
        source,
      ),
    refresh,
  );
}

export async function prefetchNativeSources(
  episodeId: string,
  variants: StreamVariant[],
  isCancelled: () => boolean = () => false,
  source: StreamSourceId = DEFAULT_STREAM_SOURCE,
): Promise<void> {
  if (isCancelled()) return;
  const queue = variants.filter(isNativeVariant);
  let cursor = 0;
  const worker = async () => {
    while (!isCancelled() && cursor < queue.length) {
      const variant = queue[cursor++];
      await attempt(loadSources(episodeId, buildVariantId(variant), source));
    }
  };

  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
}
