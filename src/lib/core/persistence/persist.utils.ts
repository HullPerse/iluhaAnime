import type { TrailingScheduler } from "@/types/core/persist";
import * as z from "zod/mini";

import { Debouncer } from "@hullperse/hp_utils/debounce";
import { attemptSync } from "@hullperse/hp_utils/attempt";
import { isArray, isObject } from "@hullperse/hp_utils/is";
import { parseJson } from "@/lib/core/persistence/schema.utils";
import type {
  PersistEnvelope,
  PersistOptions,
  PersistedData,
  Persistor,
} from "@/types/core/persist";

const PERSIST_FORMAT_VER = 1;

export function persistKey(storeName: string): string {
  return `iluha.v1.${storeName}`;
}

export function persistBackupKey(storeName: string): string {
  return `${persistKey(storeName)}.lastgood`;
}

const EnvelopeSchema = z.object({
  f: z.literal(PERSIST_FORMAT_VER),
  store: z.string(),
  sv: z.number(),
  ts: z.optional(z.number()),
  data: z.unknown(),
});

const CompiledEnvelope = z.compile(EnvelopeSchema);

function isDataRecord(value: unknown): value is Record<string, unknown> {
  if (!isObject(value) || isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);

  return proto === Object.prototype || proto === null;
}

function readEnvelope(raw: string, storeName: string): PersistedData | null {
  const parsed = parseJson(raw, CompiledEnvelope);

  if (!parsed.ok || parsed.value.store !== storeName) return null;

  if (!isDataRecord(parsed.value.data)) return null;

  return { data: parsed.value.data, schemaVersion: parsed.value.sv };
}

export function createPersistor(options: PersistOptions): Persistor {
  const key = persistKey(options.storeName);
  const debounceMs = options.debounceMs ?? 250;
  const backupKey = persistBackupKey(options.storeName);
  const now = options.now ?? Date.now;
  let pendingChanges: Record<string, unknown> | undefined;

  const report = (scope: string, error: unknown): void => {
    options.onError?.(scope, error);
  };

  const persistNow = (data: Record<string, unknown>): void => {
    const envelope: PersistEnvelope = {
      f: PERSIST_FORMAT_VER,
      store: options.storeName,
      sv: options.schemaVersion,
      ts: now(),
      data,
    };
    const [storage, storageError] = attemptSync(() => options.getStorage());

    if (storageError !== null) {
      report("persist.storage", storageError);

      return;
    }

    if (!storage) return;
    const [, writeError] = attemptSync(() => {
      const raw = storage.getItem(key);

      if (pendingChanges) {
        const previous = raw ? readEnvelope(raw, options.storeName) : null;

        if (previous?.schemaVersion === options.schemaVersion) {
          envelope.data = { ...previous.data, ...pendingChanges };
        }
      }

      if (raw && readEnvelope(raw, options.storeName) !== null) {
        const [, backupError] = attemptSync(() => {
          storage.setItem(backupKey, raw);
        });

        if (backupError !== null) report("persist.backup", backupError);
      }

      storage.setItem(key, JSON.stringify(envelope));
      pendingChanges = undefined;
    });

    if (writeError !== null) report("persist.write", writeError);
  };

  const writer = createTrailingSched<Record<string, unknown>>(
    (data) => persistNow(data),
    debounceMs,
  );

  const flush = (): void => {
    writer.flush();
  };

  return {
    write: (data, changes) => {
      pendingChanges = changes ? { ...pendingChanges, ...changes } : undefined;
      writer.arm(data);
    },
    flush,
    read: () => {
      const [storage, storageError] = attemptSync(() => options.getStorage());

      if (storageError !== null) {
        report("persist.storage", storageError);

        return options.fallback?.() ?? null;
      }

      if (!storage) return options.fallback?.() ?? null;
      const [raw, readError] = attemptSync(() => storage.getItem(key));

      if (readError !== null) {
        report("persist.read", readError);

        return options.fallback?.() ?? null;
      }

      if (raw) {
        const envelope = readEnvelope(raw, options.storeName);

        if (envelope !== null) return envelope;
      }

      const [backupRaw, backupReadError] = attemptSync(() => storage.getItem(backupKey));

      if (backupReadError !== null) report("persist.read", backupReadError);

      if (backupRaw) {
        const backup = readEnvelope(backupRaw, options.storeName);

        if (backup !== null) return backup;
      }

      return options.fallback?.() ?? null;
    },
    dispose: () => {
      writer.cancel();
      pendingChanges = undefined;
    },
  };
}

function createTrailingSched<T>(task: (value: T) => void, delayMs: number): TrailingScheduler<T> {
  const pacer = new Debouncer((value: T) => task(value), { wait: delayMs });

  return {
    arm: (value) => pacer.maybeExecute(value),
    flush: () => pacer.flush(),
    cancel: () => pacer.cancel(),
  };
}
