import type { FatalInfo, FatalKind } from "../types/core/fatal.d.ts";

/** Number of global errors inside the window that escalates the overlay. */
export const GLOBAL_ESCALATE_COUNT = 3;
/** Sliding window for global error escalation. */
export const GLOBAL_ESCALATE_WINDOW_MS = 10_000;

const SCOPE_FATAL_KINDS: Record<string, FatalKind> = {
  startup: "startup",
  "global-loop": "global-loop",
};

const CHUNK_PATTERNS = [
  /loading chunk/i,
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /dynamically imported module/i,
];

function readName(value: unknown): string {
  if (typeof value === "object" && value !== null && "name" in value) {
    const name = (value as { name?: unknown }).name;

    return typeof name === "string" ? name : "";
  }

  return "";
}

function readMessage(value: unknown): string {
  if (value instanceof Error) return value.message || String(value);
  if (typeof value === "object" && value !== null && "message" in value) {
    const message = (value as { message?: unknown }).message;
    if (typeof message === "string" && message.length > 0) return message;
  }

  return String(value);
}

function readStack(value: unknown): string | undefined {
  if (value instanceof Error && typeof value.stack === "string") return value.stack;

  return undefined;
}

function readCode(value: unknown): string {
  if (typeof value === "object" && value !== null && "code" in value) {
    const code = (value as { code?: unknown }).code;

    return typeof code === "string" ? code : "";
  }

  return "";
}

/** Detects a failed dynamic import by name, code, or message. */
export function isChunkError(value: unknown): boolean {
  if (readName(value) === "ChunkLoadError") return true;
  if (readCode(value) === "CHUNK_LOAD_FAILED") return true;

  return CHUNK_PATTERNS.some((pattern) => pattern.test(readMessage(value)));
}

const RESIZE_OBSERVER_LOOP = /resizeobserver loop/i;

/** Detects the benign ResizeObserver loop warning. */
export function isResizeObserverLoopError(value: unknown): boolean {
  return RESIZE_OBSERVER_LOOP.test(readMessage(value));
}

/** Normalizes any thrown value into the fatal overlay record. */
export function toFatalInfo(
  value: unknown,
  context?: { scope: string; route?: string; themeName?: string; timestamp?: number },
): FatalInfo {
  const scope = context?.scope ?? "render";
  const kind: FatalKind = SCOPE_FATAL_KINDS[scope] ?? (isChunkError(value) ? "chunk" : "render");

  return {
    kind,
    message: readMessage(value),
    stack: readStack(value),
    scope,
    themeName: context?.themeName ?? "win95",
    route: context?.route ?? "/",
    timestamp: context?.timestamp ?? Date.now(),
    retryCount: 0,
  };
}

/** Checks whether the supplied timestamps reached the escalation count. */
export function shouldEscalateGlobal(stamps: readonly number[], now: number): boolean {
  const recent = stamps.filter((stamp) => now - stamp < GLOBAL_ESCALATE_WINDOW_MS);

  return recent.length >= GLOBAL_ESCALATE_COUNT;
}

const globalStamps: number[] = [];

/** Records a global error and reports whether the overlay should escalate. */
export function noteGlobalError(now: number = Date.now()): boolean {
  globalStamps.push(now);
  while (globalStamps.length > 0 && now - globalStamps[0] >= GLOBAL_ESCALATE_WINDOW_MS) {
    globalStamps.shift();
  }

  return globalStamps.length >= GLOBAL_ESCALATE_COUNT;
}

/** Clears the module-level global error timestamps. */
export function resetGlobalErrors(): void {
  globalStamps.length = 0;
}
