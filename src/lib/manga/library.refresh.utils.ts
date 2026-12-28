import { attempt, attemptRetry, reportBackgroundError } from "@hullperse/hp_utils/attempt";

import { getMangaLibrary, getMangaSources, refreshMangaChapters } from "@/api/manga.api";
import { mangaRatingVisible, sourceShowsNsfw } from "@/lib/manga/nsfw.utils";
import { settingsAtoms } from "@/store/settings.store";
import type { LibraryRefreshProg, MangaRefreshOpts } from "@/types/manga/library";

const RETRY = {
  attempts: 3,
  delay: 1000,
  backoff: 2,
  maxDelay: 8000,
};

function isTransient(error: Error): boolean {
  return error.message === "Network" || error.message === "RateLimited";
}

/**
 * Refreshes saved library titles one by one, limited to `status` when it is not
 * empty. Requests are sequential because the native clients already pace each
 * source. Transient failures are retried with backoff; the run stops when
 * `signal` aborts.
 */
export async function refreshMangaLibrary({
  status = "",
  scope = "",
  signal,
  background = false,
  onProgress,
  onNotification,
}: MangaRefreshOpts = {}): Promise<LibraryRefreshProg> {
  const nsfw = settingsAtoms.mangaSourceNsfw.get();
  const [library, sources] = await Promise.all([
    getMangaLibrary(true),
    background ? getMangaSources() : undefined,
  ]);
  const enabledSources =
    sources && new Set(sources.filter((row) => row.enabled).map((row) => row.id));
  const items = library.items.filter((item) => {
    if (status && item.status !== status) return false;

    return enabledSources
      ? enabledSources.has(item.source) && mangaRatingVisible(item.rating, nsfw, item.source)
      : true;
  });
  const progress: LibraryRefreshProg = { done: 0, total: items.length, failed: 0, scope };
  onProgress?.({ ...progress });

  for (const item of items) {
    if (signal?.aborted) break;

    const request = () =>
      refreshMangaChapters(item.source, item.mangaId, sourceShowsNsfw(nsfw, item.source), true);
    const [details, error] = await (background
      ? attempt(request())
      : attemptRetry(request, { ...RETRY, signal, shouldRetry: isTransient }));

    if (signal?.aborted) break;

    if (error !== null) {
      progress.failed += 1;
      reportBackgroundError(background ? "manga.refresh" : "manga.refresh.manual", error);
    } else if (details.notification) onNotification?.(item, details.notification);

    progress.done += 1;
    onProgress?.({ ...progress });
  }

  return progress;
}
