export type ScraperBreakerState = "closed" | "open" | "half_open";

export type ScraperErrorClass = "blocked" | "auth" | "permanent" | "transient" | "network";

export interface ScraperSourceStatus {
  source: string;
  state: ScraperBreakerState;
  blocked: boolean;
  consecutiveFailures: number;
  retryAfterMs: number | null;
  lastErrorClass: ScraperErrorClass | null;
  lastError: string | null;
  lastSuccessAgeMs: number | null;
}
