import type { MangaSource } from "@/api/manga.api";
import { ipcErrorCode } from "@/lib/core/system/ipc.error.utils";

export function mangaSourceReadRetry(source: MangaSource) {
  if (source !== "ranobelib") return false;

  return retryMangaRead;
}

export function retryMangaRead(failureCount: number, error: Error) {
  const code = ipcErrorCode(error) ?? error.message;

  return failureCount === 0 && (code === "Network" || code === "RateLimited");
}
