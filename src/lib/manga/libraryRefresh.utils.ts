import { attemptRetry, reportBackgroundError } from "@hullperse/hp_utils/attempt";

import { getMangaLibrary, refreshMangaChapters } from "@/api/manga.api";
import { sourceShowsNsfw } from "@/lib/manga/nsfw.utils";
import { settingsAtoms } from "@/store/settings.store";

export interface LibraryRefreshProgress {
  done: number;
  total: number;
  failed: number;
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
 * Refreshes every saved library title one by one. Requests are sequential
 * because the native clients already pace each source. Transient failures are
 * retried with backoff; the run stops when `signal` aborts.
 */
export async function refreshMangaLibrary({
  signal,
  onProgress,
}: {
  signal?: AbortSignal;
  onProgress?: (progress: LibraryRefreshProgress) => void;
} = {}): Promise<LibraryRefreshProgress> {
  const library = await getMangaLibrary(true);
  const nsfw = settingsAtoms.mangaSourceNsfw.get();
  const progress = { done: 0, total: library.items.length, failed: 0 };
  onProgress?.({ ...progress });

  for (const item of library.items) {
    if (signal?.aborted) break;

    const [, error] = await attemptRetry(
      () =>
        refreshMangaChapters(item.source, item.mangaId, sourceShowsNsfw(nsfw, item.source), true),
      { ...RETRY, signal, shouldRetry: isTransient }
    );

    if (signal?.aborted) break;

    if (error !== null) {
      progress.failed += 1;
      reportBackgroundError("manga.refresh.manual", error);
    }

    progress.done += 1;
    onProgress?.({ ...progress });
  }

  return progress;
}
