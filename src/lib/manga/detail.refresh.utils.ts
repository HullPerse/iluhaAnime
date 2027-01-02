import { attempt, attemptRetry } from "@hullperse/hp_utils/attempt";
import type { QueryClient } from "@tanstack/react-query";

import { refreshMangaChapters } from "@/api/manga.api";
import type { MangaDetails, MangaSource } from "@/api/manga.api";
import { QUERY_PRESETS } from "@/config/system/query.config";
import { patchLibraryDetails } from "@/lib/manga/library.cache.utils";
import { retryMangaRead } from "@/lib/manga/source.retry.utils";
import type { MangaDetailPending, MangaDetailRequest } from "@/types/manga/detail";
import type { MangaLibDomain } from "@/types/ui/settings";

export const DETAILS_FRESH_MS = QUERY_PRESETS.slow.staleTime;

export function cachedDetailsKey(
  source: MangaSource,
  id: string,
): readonly ["manga", "cached", MangaSource, string] {
  return ["manga", "cached", source, id];
}

export function detailRequestKey(
  source: MangaSource,
  id: string,
  nsfw: boolean,
  domain: MangaLibDomain | null,
): string {
  return JSON.stringify([source, id, nsfw, domain]);
}

export function isMangaDetailsStale(updatedAt: number, now = Date.now()): boolean {
  return updatedAt <= 0 || now - updatedAt >= DETAILS_FRESH_MS;
}

export function isDetailAbort(error: Error): boolean {
  return error.message === "Aborted";
}

async function runDetailRefresh(
  params: MangaDetailRequest,
  controller: AbortController,
): Promise<MangaDetails> {
  const request = () => refreshMangaChapters(params.source, params.id, params.nsfw);
  const [result, error] = params.manual
    ? await attempt(request())
    : await attemptRetry(request, {
        attempts: 2,
        delay: 1000,
        signal: controller.signal,
        shouldRetry: (failure, count) => retryMangaRead(count - 1, failure),
      });

  if (controller.signal.aborted) throw new Error("Aborted");
  if (error !== null) throw error;
  const key = cachedDetailsKey(params.source, params.id);

  params.client.setQueryData(key, result);
  patchLibraryDetails(params.client, params.source, params.id, result);

  return result;
}

class DetailRequests {
  private readonly active = new WeakMap<QueryClient, Map<string, MangaDetailPending>>();
  private readonly retained = new WeakMap<QueryClient, Map<string, number>>();

  retain(client: QueryClient, key: string): void {
    const counts = this.countsFor(client);

    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  release(client: QueryClient, key: string): void {
    const counts = this.countsFor(client);
    const next = (counts.get(key) ?? 0) - 1;

    if (next > 0) {
      counts.set(key, next);

      return;
    }

    counts.delete(key);
    queueMicrotask(() => {
      if (this.retained.get(client)?.has(key)) return;
      this.cancel(client, key);
    });
  }

  request(params: MangaDetailRequest): Promise<MangaDetails> {
    const map = this.mapFor(params.client);
    const current = map.get(params.key);

    if (current && (!params.manual || current.manual)) return current.promise;

    if (current) {
      current.controller.abort();
      map.delete(params.key);
    }

    const controller = new AbortController();
    const promise = runDetailRefresh(params, controller);
    const record: MangaDetailPending = { controller, manual: params.manual, promise };

    map.set(params.key, record);
    const clear = (): void => {
      if (map.get(params.key) === record) map.delete(params.key);
    };

    promise.then(clear, clear);

    return promise;
  }

  private cancel(client: QueryClient, key: string): void {
    const map = this.active.get(client);
    const record = map?.get(key);

    if (!map || !record) return;
    record.controller.abort();
    map.delete(key);
  }

  private countsFor(client: QueryClient): Map<string, number> {
    const existing = this.retained.get(client);

    if (existing) return existing;
    const created = new Map<string, number>();

    this.retained.set(client, created);

    return created;
  }

  private mapFor(client: QueryClient): Map<string, MangaDetailPending> {
    const existing = this.active.get(client);

    if (existing) return existing;
    const created = new Map<string, MangaDetailPending>();

    this.active.set(client, created);

    return created;
  }
}

export const mangaDetailRequests = new DetailRequests();
