import type { MangaSource } from "@/api/manga.api";
import { ipcErrorCode } from "@/lib/core/system/ipcError.utils";

export function mangaSourceReadRetry(source: MangaSource) {
  if (source !== "ranobelib") return false;

  return retryTransientMangaRead;
}

export function retryTransientMangaRead(failureCount: number, error: Error) {
  const code = ipcErrorCode(error) ?? error.message;

  return failureCount === 0 && (code === "Network" || code === "RateLimited");
}
