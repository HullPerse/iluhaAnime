import type { ScraperSourceStatus } from "@/types/api/scraper";

export function retrySeconds(status: ScraperSourceStatus): number {
  if (status.retryAfterMs === null) return 0;

  return Math.max(1, Math.ceil(status.retryAfterMs / 1000));
}

export function isSourcePaused(status: ScraperSourceStatus | null): boolean {
  return status !== null && status.state !== "closed";
}

export function findScraperStatus(
  statuses: readonly ScraperSourceStatus[] | undefined,
  source: string,
): ScraperSourceStatus | null {
  return statuses?.find((status) => status.source === source) ?? null;
}
