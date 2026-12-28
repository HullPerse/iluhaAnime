import { ignore } from "@/lib/core/shared/promise.utils";
import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Serializes cancel-then-invalidate resyncs for a single query key and keeps the latest queued revision.
 * @param client Query client owning the cached resource.
 * @param queryKey Exact cache key to resynchronize.
 * @param readRevision Reads the latest observed source revision.
 * @param isActive Returns whether the owning view still accepts updates.
 * @returns Callback that requests a resync at the latest revision.
 */
export function createRevisionSync(
  client: QueryClient,
  queryKey: QueryKey,
  readRevision: () => number | undefined,
  isActive: () => boolean,
): (revision?: number) => void {
  const filter = { queryKey, exact: true };
  let syncing = false;
  let queuedRevision = 0;
  let queuedSnapshot = false;

  const resync = (revision?: number): void => {
    if (!isActive()) return;
    if (syncing) {
      if (revision === undefined) queuedSnapshot = true;
      else queuedRevision = Math.max(queuedRevision, revision);

      return;
    }
    syncing = true;
    const run = client
      .cancelQueries(filter)
      .then(async () => {
        if (isActive()) await client.invalidateQueries(filter);
      })
      .finally(() => {
        syncing = false;
        if (!isActive()) return;
        const snapshot = queuedSnapshot;
        const latest = queuedRevision;
        queuedSnapshot = false;
        queuedRevision = 0;
        if (snapshot || latest > (readRevision() ?? 0)) resync();
      });
    ignore(run);
  };

  return resync;
}
