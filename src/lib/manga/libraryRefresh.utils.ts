import { attemptRetry, reportBackgroundError } from "@hullperse/hp_utils/attempt";

import { getMangaLibrary, refreshMangaChapters, type LibraryCopy } from "@/api/manga.api";
import type { MangaUpdateNotification } from "@/lib/manga/mangaNotifications.utils";
import { sourceShowsNsfw } from "@/lib/manga/nsfw.utils";
import { settingsAtoms } from "@/store/settings.store";

export interface LibraryRefreshProgress {
  done: number;
  total: number;
  failed: number;
  /** Status label fixed when the run starts, so a tab switch cannot mislabel it. */
  scope: string;
}

const RETRY = {
  attempts: 3,
  delay: 1000,
  backoff: 2,
  maxDelay: 8000,
} as const;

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
  onProgress,
  onNotification,
}: {
  status?: string;
  scope?: string;
  signal?: AbortSignal;
  onProgress?: (progress: LibraryRefreshProgress) => void;
  onNotification?: (item: LibraryCopy, notification: MangaUpdateNotification) => void;
} = {}): Promise<LibraryRefreshProgress> {
  const library = await getMangaLibrary(true);
  const nsfw = settingsAtoms.mangaSourceNsfw.get();
  const items =
    status === "" ? library.items : library.items.filter((item) => item.status === status);
  const progress: LibraryRefreshProgress = { done: 0, total: items.length, failed: 0, scope };
  onProgress?.({ ...progress });

  for (const item of items) {
    if (signal?.aborted) break;

    const [details, error] = await attemptRetry(
      () =>
        refreshMangaChapters(item.source, item.mangaId, sourceShowsNsfw(nsfw, item.source), true),
      { ...RETRY, signal, shouldRetry: isTransient }
    );

    if (signal?.aborted) break;

    if (error !== null) {
      progress.failed += 1;
      reportBackgroundError("manga.refresh.manual", error);
    } else if (details.notification) onNotification?.(item, details.notification);

    progress.done += 1;
    onProgress?.({ ...progress });
  }

  return progress;
}
