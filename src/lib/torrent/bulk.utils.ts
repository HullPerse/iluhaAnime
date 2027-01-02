import { attemptAllLimit } from "@hullperse/hp_utils/result";
import type { TorrentCheckResult } from "@/types/torrent/torrent";

export function splitRecheckOutcome<T>(
  targets: readonly T[],
  results: readonly (TorrentCheckResult | null)[],
): { lost: T[]; failed: number } {
  const lost: T[] = [];
  let failed = 0;
  targets.forEach((target, index) => {
    const result = results[index];

    if (result === undefined || result === null) {
      failed += 1;
    } else if (result.missing.length > 0) {
      lost.push(target);
    }
  });

  return { lost, failed };
}

export function pruneSelectionIds(
  selected: ReadonlySet<number>,
  allowedIds: ReadonlySet<number>,
): ReadonlySet<number> {
  if (selected.size === 0) return selected;
  const keep = new Set<number>();
  let dropped = false;

  for (const id of selected) {
    if (allowedIds.has(id)) keep.add(id);
    else dropped = true;
  }

  return dropped ? keep : selected;
}

export function pruneSelection<T extends { id: number }>(
  selected: ReadonlySet<number>,
  allowed: readonly T[],
): ReadonlySet<number> {
  if (selected.size === 0) return selected;
  const allowedIds = new Set(allowed.map((row) => row.id));

  return pruneSelectionIds(selected, allowedIds);
}

export const BULK_CONCURRENCY = 5;

export async function applyBulkAction<T>(
  targets: readonly T[],
  act: (target: T) => Promise<unknown>,
  limit = BULK_CONCURRENCY,
): Promise<{ done: number; failed: number }> {
  const results = await attemptAllLimit(targets, limit, act);
  const failed = results.filter((result) => !result.ok || result.value === false).length;

  return { done: results.length - failed, failed };
}
