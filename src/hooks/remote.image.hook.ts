import type {
  RemoteFetchOutcome,
  RemotePriority,
  RemoteTaskState,
  FetchQueueEntry,
  FetchQueue,
} from "@/types/core/remote.image";
import { useEffect, useState } from "react";
import { reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { isArray, isError } from "@hullperse/hp_utils/is";

import { isSourceImage } from "@/lib/graphics/images.utils";
import { isAniListPlaceholder } from "@/lib/anilist/image.utils";
import { effectiveProxyUrl } from "@/lib/core/system/proxy.utils";
import { assetUrl } from "@/lib/graphics/image.utils";
import { invokeTyped } from "@/lib/core/system/invoke.utils";
import { createIndexedDeque, type IndexedDeque } from "@hullperse/hp_utils/indexedDeque";
import { createLruCache, inflightFetch } from "@hullperse/hp_utils/lruCache";
import { settingsAtoms } from "@/store/settings.store";
import type { UserImageFile } from "@/types/core/userimage";

const REMOTE_IMG_CONC = 4;
const PREFETCH_BATCH_SIZE = 8;
const REMOTE_CANCELLED = Symbol("remote.cancelled");

const resolvedUrls = createLruCache<string, string>(500);
const inflight = new Map<string, Promise<RemoteFetchOutcome>>();
const remoteSubscribers = new Map<string, number>();
const remoteTasks = new Map<string, RemoteTaskState>();
const highPriority: IndexedDeque<string, RemoteTaskState> = createIndexedDeque();
const lowPriority: IndexedDeque<string, RemoteTaskState> = createIndexedDeque();
const activeTasks = new Set<RemoteTaskState>();
const HIGH_PRIORITY_LIMIT = 32;
let activeRemoteFetches = 0;
let remoteScope: Set<string> | null = null;
let cacheGeneration = 0;

export const STREAM_COVER_REFERER = "https://animelib.org/";

const streamCovers = createLruCache<string, string>(300);
const streamInflight = new Map<string, Promise<string | null>>();
let streamCoverScope: Set<string> | null = null;
let streamGeneration = 0;

const STREAM_COVER_CONC = 6;

function createFetchQueue(concurrency: number): FetchQueue {
  let active = 0;
  const queue: IndexedDeque<string, FetchQueueEntry> = createIndexedDeque();

  const pump = (): void => {
    while (active < concurrency) {
      const entry = queue.popFront();

      if (!entry) return;
      active += 1;
      entry[1].start();
    }
  };

  return {
    run: (task, key) =>
      new Promise<string | null>((resolve, reject) => {
        let settled = false;
        const settle = (value: string | null): void => {
          if (settled) return;
          settled = true;
          resolve(value);
        };

        queue.pushBack(key, {
          cancel: () => settle(null),
          start: () => {
            task()
              .then((value) => {
                active -= 1;
                pump();
                settle(value);

                return null;
              })
              .catch((error: unknown) => {
                active -= 1;
                pump();

                if (settled) return;
                settled = true;
                reject(isError(error) ? error : new Error("Remote fetch failed"));
              });
          },
        });
        pump();
      }),
    cancelQueued: (keep) => {
      const stale: string[] = [];

      for (const [key] of queue) {
        if (keep === null || !keep.has(key)) stale.push(key);
      }

      for (let index = stale.length - 1; index >= 0; index -= 1) {
        const key = stale[index];

        if (key === undefined) continue;
        const removed = queue.remove(key);

        if (removed) removed[1].cancel();
      }
    },
    reset: () => {
      for (const [, entry] of queue) entry.cancel();
      queue.clear();
    },
  };
}

const streamCoverQueue = createFetchQueue(STREAM_COVER_CONC);

function activeProxy(): string | null {
  const proxy = settingsAtoms.anilistProxyUrl.get();

  return proxy !== null && proxy.trim() !== "" ? proxy : null;
}

function remoteKey(url: string, proxy: string | null): string {
  return `${proxy ?? ""}\n${url}`;
}

function pumpRemoteQueue(): void {
  while (activeRemoteFetches < REMOTE_IMG_CONC) {
    const priorityEntry = highPriority.popFront();

    if (priorityEntry) {
      activeRemoteFetches += 1;
      runSingleRemoteTask(priorityEntry[1]);
      continue;
    }

    const firstEntry = lowPriority.peekFront();

    if (!firstEntry) return;
    const first = firstEntry[1];
    const batch: RemoteTaskState[] = [];

    while (batch.length < PREFETCH_BATCH_SIZE) {
      const next = lowPriority.peekFront();

      if (!next || next[1].proxy !== first.proxy) break;
      lowPriority.popFront();
      batch.push(next[1]);
    }

    activeRemoteFetches += 1;
    runRemoteBatch(batch);
  }
}

function runSingleRemoteTask(task: RemoteTaskState): void {
  activeTasks.add(task);
  invokeTyped<UserImageFile>("fetch_remote_image", {
    url: task.url,
    proxyUrl: task.proxy ?? undefined,
  })
    .then((image) => {
      task.settle(image ? assetUrl(image.path) : null);

      return null;
    })
    .catch(() => task.settle(null))
    .finally(() => {
      activeTasks.delete(task);
      activeRemoteFetches -= 1;
      pumpRemoteQueue();
    })
    .catch(() => undefined);
}

function runRemoteBatch(tasks: RemoteTaskState[]): void {
  for (const task of tasks) activeTasks.add(task);
  invokeTyped<(UserImageFile | null)[]>("fetch_remote_images", {
    urls: tasks.map((task) => task.url),
    proxyUrl: tasks[0].proxy ?? undefined,
  })
    .then((images) => {
      const list = isArray(images) ? images : [];
      tasks.forEach((task, index) => {
        const image = list[index] ?? null;
        task.settle(image ? assetUrl(image.path) : null);
      });

      return null;
    })
    .catch(() => {
      tasks.forEach((task) => task.settle(null));
    })
    .finally(() => {
      for (const task of tasks) activeTasks.delete(task);
      activeRemoteFetches -= 1;
      pumpRemoteQueue();
    })
    .catch(() => undefined);
}

function enqueueHighPriority(task: RemoteTaskState): void {
  highPriority.pushBack(task.key, task);

  while (highPriority.size > HIGH_PRIORITY_LIMIT) {
    const evicted = highPriority.popFront();

    if (!evicted) break;
    const demoted = evicted[1];

    if (remoteTasks.get(demoted.key) !== demoted) continue;
    demoted.priority = "low";
    lowPriority.pushBack(demoted.key, demoted);
  }
}

function promoteRemoteTask(task: RemoteTaskState): void {
  if (task.priority !== "low" || !lowPriority.remove(task.key)) return;
  task.priority = "high";
  enqueueHighPriority(task);
  pumpRemoteQueue();
}

function fetchCachedImage(
  remoteUrl: string,
  proxyUrl: string | null | undefined,
  priority: RemotePriority,
  deferPump = false,
): Promise<RemoteFetchOutcome> {
  if (isAniListPlaceholder(remoteUrl)) return Promise.resolve(null);
  const cached = resolvedUrls.get(remoteUrl);

  if (cached) return Promise.resolve(cached);
  const proxy = proxyUrl === undefined ? activeProxy() : proxyUrl;
  const key = remoteKey(remoteUrl, proxy);
  const existing = inflight.get(key);

  if (existing) {
    const task = remoteTasks.get(key);

    if (priority === "high" && task?.priority === "low") promoteRemoteTask(task);

    return existing;
  }

  let resolveTask: (value: RemoteFetchOutcome) => void = () => undefined;
  const promise = new Promise<RemoteFetchOutcome>((resolve) => {
    resolveTask = resolve;
  });
  let settled = false;
  let task: RemoteTaskState | null = null;
  const settleInternal = (outcome: RemoteFetchOutcome): void => {
    if (settled) return;
    settled = true;

    if (inflight.get(key) === promise) inflight.delete(key);
    if (task !== null && remoteTasks.get(key) === task) remoteTasks.delete(key);

    if (typeof outcome === "string") {
      if (task !== null && task.generation === cacheGeneration) {
        resolvedUrls.set(remoteUrl, outcome);
      }
    }
    resolveTask(outcome);
  };

  const created: RemoteTaskState = {
    url: remoteUrl,
    proxy,
    key,
    priority,
    settle: (path: string | null) => settleInternal(path),
    cancel: () => settleInternal(REMOTE_CANCELLED),
    generation: cacheGeneration,
  };

  task = created;
  remoteTasks.set(key, created);
  inflight.set(key, promise);

  if (priority === "high") enqueueHighPriority(created);
  else lowPriority.pushBack(created.key, created);

  if (!deferPump) pumpRemoteQueue();

  return promise;
}

export function resetRemoteImageCache(): void {
  cacheGeneration += 1;
  streamGeneration += 1;
  cancelRemoteImgQueue();
  resolvedUrls.clear();
  inflight.clear();
  remoteSubscribers.clear();
  remoteTasks.clear();
  remoteScope = null;
  streamCovers.clear();
  streamInflight.clear();
  streamCoverScope = null;
  streamCoverQueue.reset();
}

function cancelOutOfScope(
  queue: IndexedDeque<string, RemoteTaskState>,
  scope: ReadonlySet<string>,
): void {
  const stale: string[] = [];

  for (const [key, task] of queue) {
    if (!scope.has(task.url)) stale.push(key);
  }

  for (let index = stale.length - 1; index >= 0; index -= 1) {
    const key = stale[index];

    if (key === undefined) continue;
    const removed = queue.remove(key);

    if (removed) removed[1].cancel();
  }
}

export function setRemoteImageScope(urls: Iterable<string> | null): void {
  remoteScope = urls === null ? null : new Set(urls);

  if (remoteScope === null) return;
  const scope = remoteScope;

  cancelOutOfScope(highPriority, scope);
  cancelOutOfScope(lowPriority, scope);
}

function subscribeRemoteImage(key: string): void {
  remoteSubscribers.set(key, (remoteSubscribers.get(key) ?? 0) + 1);
}

function cancelRemoteTask(key: string): void {
  const task = remoteTasks.get(key);

  if (!task || activeTasks.has(task)) return;
  const queue = task.priority === "high" ? highPriority : lowPriority;

  if (queue.get(task.key) !== task) return;
  queue.remove(task.key);
  task.cancel();
}

function releaseRemoteImage(key: string): void {
  const count = remoteSubscribers.get(key) ?? 0;

  if (count > 1) {
    remoteSubscribers.set(key, count - 1);

    return;
  }

  remoteSubscribers.delete(key);
  cancelRemoteTask(key);
}

function cancelRemoteQueue(queue: IndexedDeque<string, RemoteTaskState>): void {
  let entry = queue.popBack();

  while (entry) {
    entry[1].cancel();
    entry = queue.popBack();
  }
}

export function cancelRemoteImgQueue(): void {
  cancelRemoteQueue(highPriority);
  cancelRemoteQueue(lowPriority);
}

export function fetchRemoteImgSrc(
  remoteUrl: string,
  proxyUrl?: string | null,
): Promise<string | null> {
  const proxy = proxyUrl === undefined ? activeProxy() : proxyUrl;

  return invokeTyped<UserImageFile>("fetch_remote_image", {
    url: remoteUrl,
    full: true,
    proxyUrl: proxy ?? undefined,
  })
    .then((image) => image?.path ?? null)
    .catch(() => null);
}

function fetchStreamCover(remoteUrl: string): Promise<string | null> {
  const cached = streamCovers.get(remoteUrl);

  if (cached) return Promise.resolve(cached);
  const fromSource = isSourceImage(remoteUrl);
  const downloadUrl = remoteUrl.replace(
    /^https:\/\/cover\.mangalib\.me\//u,
    "https://cover.imglib.info/",
  );
  const request = fromSource
    ? {
        url: downloadUrl,
        referer: STREAM_COVER_REFERER,
        proxyUrl:
          effectiveProxyUrl(
            settingsAtoms.animelibProxyUrl.get(),
            settingsAtoms.anilistProxyUrl.get(),
          ) ?? undefined,
      }
    : { url: remoteUrl, proxyUrl: settingsAtoms.anilistProxyUrl.get() ?? undefined };

  const generation = streamGeneration;

  return inflightFetch(streamInflight, remoteUrl, () =>
    streamCoverQueue.run(
      () =>
        invokeTyped<UserImageFile>("fetch_remote_image", request)
          .then((image) => {
            if (!image) return null;
            const url = assetUrl(image.path);

            if (generation === streamGeneration) streamCovers.set(remoteUrl, url);

            return url;
          })
          .catch(() => null),
      remoteUrl,
    ),
  );
}

export function setStreamCoverScope(urls: Iterable<string> | null): void {
  streamCoverScope = urls === null ? null : new Set(urls);
  streamCoverQueue.cancelQueued(streamCoverScope);
}

export function useStreamCover(remoteUrl: string | null | undefined): string | null {
  const [src, setSrc] = useState<string | null>(() =>
    remoteUrl ? (streamCovers.get(remoteUrl) ?? null) : null,
  );
  useEffect(() => {
    if (!remoteUrl) {
      setSrc(null);

      return;
    }

    let cancelled = false;
    setSrc(streamCovers.get(remoteUrl) ?? null);
    fetchStreamCover(remoteUrl)
      .then((url) => {
        if (!cancelled) setSrc(url);

        return null;
      })
      .catch((error: unknown) => reportBackgroundError("srchooksremoteImage", error));

    return () => {
      cancelled = true;
    };
  }, [remoteUrl]);

  return src;
}

export function prefetchRemoteImages(
  urls: (string | null | undefined)[],
  proxyUrl?: string | null,
): Promise<void> {
  const proxy = proxyUrl === undefined ? activeProxy() : proxyUrl;
  const pending: Promise<RemoteFetchOutcome>[] = [];

  for (const raw of urls) {
    if (!raw) continue;

    if (resolvedUrls.has(raw)) continue;
    const key = remoteKey(raw, proxy);
    const existing = inflight.get(key);

    if (existing) {
      pending.push(existing);
      continue;
    }

    pending.push(fetchCachedImage(raw, proxy, "low", true));
  }

  pumpRemoteQueue();

  return Promise.all(pending).then(() => undefined);
}

export function useRemoteImageStatus(
  rawUrl: string | null | undefined,
  proxyUrl?: string | null,
): {
  src: string | null;
  failed: boolean;
} {
  const remoteUrl = rawUrl && !isAniListPlaceholder(rawUrl) ? rawUrl : null;
  const [state, setState] = useState<{ src: string | null; failed: boolean }>(() => {
    if (!remoteUrl) return { src: null, failed: false };

    return { src: resolvedUrls.get(remoteUrl) ?? null, failed: false };
  });
  useEffect(() => {
    if (!remoteUrl) {
      setState({ src: null, failed: false });

      return;
    }

    let cancelled = false;
    setState({ src: resolvedUrls.get(remoteUrl) ?? null, failed: false });
    const proxy = proxyUrl === undefined ? activeProxy() : proxyUrl;
    const key = remoteKey(remoteUrl, proxy);
    subscribeRemoteImage(key);
    fetchCachedImage(remoteUrl, proxy, "high")
      .then((outcome) => {
        if (cancelled || outcome === REMOTE_CANCELLED || typeof outcome === "symbol") return null;
        setState({ src: outcome, failed: outcome === null });

        return null;
      })
      .catch((error: unknown) => reportBackgroundError("srchooksremoteImage", error));

    return () => {
      cancelled = true;
      releaseRemoteImage(key);
    };
  }, [remoteUrl, proxyUrl]);

  return state;
}

export function useRemoteImage(
  remoteUrl: string | null | undefined,
  proxyUrl?: string | null,
): string | null {
  return useRemoteImageStatus(remoteUrl, proxyUrl).src;
}
