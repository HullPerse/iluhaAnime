import { systemApi } from "@/api/system.api";
import { attemptSequence } from "@hullperse/hp_utils/attempt";
import type { AppCacheRecord, RawAppCacheRecord } from "@/types/core/cache";

export type { AppCacheRecord } from "@/types/core/cache";

export async function readAppCache<T>(
  namespace: string,
  key: string,
): Promise<AppCacheRecord<T> | null> {
  let record: AppCacheRecord<T> | null = null;
  const error = await attemptSequence([
    async () => {
      const raw = await systemApi.getAppCache<RawAppCacheRecord | null>(namespace, key);
      record = raw === null ? null : { ...raw, payload: JSON.parse(raw.payload) as T };
    },
  ]);

  return error === null ? record : null;
}

export async function writeAppCache<T>(
  namespace: string,
  key: string,
  payload: T,
  ttlSeconds?: number,
): Promise<boolean> {
  const error = await attemptSequence([
    () => systemApi.putAppCache(namespace, key, JSON.stringify(payload), ttlSeconds ?? null),
  ]);

  return error === null;
}

export async function deleteAppCache(namespace: string, key: string): Promise<boolean> {
  const error = await attemptSequence([() => systemApi.deleteAppCache(namespace, key)]);

  return error === null;
}
