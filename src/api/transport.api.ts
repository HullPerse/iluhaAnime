import type { RegisteredCommandName } from "@/types/core/ipc.generated";
import { attemptSync } from "@hullperse/hp_utils/attempt";
import { isArray, isObject, isString } from "@hullperse/hp_utils/is";
import { invokeCommand } from "@/lib/core/system/invoke.utils";
import { recordIpcDedupHit } from "@/lib/core/system/ipc.stats.utils";
import { inflightFetch } from "@hullperse/hp_utils/lruCache";
import type { ApiTransport } from "@/types/core/transport";

export {
  getIpcStats as getTransportStats,
  resetIpcStats as resetTransportStats,
} from "@/lib/core/system/ipc.stats.utils";

const inflight = new Map<string, Promise<unknown>>();

const DEDUP_KEY_LIMIT = 4096;

function exceedsJsonBudget(value: unknown, limit: number): boolean {
  let size = 0;
  const visit = (item: unknown, depth: number): void => {
    if (size > limit) return;

    if (isString(item)) {
      size += item.length + 2;

      return;
    }

    if (!isObject(item)) {
      size += 8;

      return;
    }

    if (depth >= 8) {
      size = limit + 1;

      return;
    }

    if (isArray(item)) {
      size += item.length + 1;

      for (const child of item) {
        visit(child, depth + 1);

        if (size > limit) return;
      }

      return;
    }

    for (const [key, child] of Object.entries(item)) {
      size += key.length + 4;
      visit(child, depth + 1);

      if (size > limit) return;
    }

    size += 1;
  };

  visit(value, 0);

  return size > limit;
}

function dedupKey(command: RegisteredCommandName, args?: Record<string, unknown>): string | null {
  if (exceedsJsonBudget(args ?? null, DEDUP_KEY_LIMIT)) return null;
  const [raw] = attemptSync(() => JSON.stringify(args ?? null));

  if (raw === null || raw.length > DEDUP_KEY_LIMIT) return null;

  return `${command}:${raw}`;
}

export function clearInflight(): void {
  inflight.clear();
}

export const tauriTransport: ApiTransport = {
  call: <T>(
    command: RegisteredCommandName,
    args?: Record<string, unknown>,
  ): Promise<Awaited<T>> => {
    const key = dedupKey(command, args);

    if (!key) return invokeCommand<T>(command, args);

    if (inflight.has(key)) recordIpcDedupHit(command);

    return inflightFetch(inflight, key, () => invokeCommand<T>(command, args)) as Promise<
      Awaited<T>
    >;
  },
};
