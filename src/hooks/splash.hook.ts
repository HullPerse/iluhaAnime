import type { GatingKey } from "@/types/core/splash";
import { useCallback, useEffect, useRef, useState } from "react";

import { systemApi } from "@/api/system.api";
import { scheduleTask, sleep } from "@hullperse/hp_utils/shared";
import type { ScheduledTask, SleepTask } from "@/types/core/shared";
import { detectMigrations } from "@/lib/core/persistence/migrations.utils";
import {
  awaitCacheReady,
  awaitSignal,
  isIndexReady,
  isSpellingReady,
  onIndexReady,
  onSpellingReady,
} from "@/lib/core/system/signals.utils";
import { attempt, attemptSync, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { isError } from "@hullperse/hp_utils/is";
import type { DatabaseStatus } from "@/types/core/db";
import type {
  DbCheckResult,
  SplashOptions,
  SplashStage,
  SplashStageId,
  SplashStageStatus,
} from "@/types/core/splash";

const DEFAULT_MIN_MS = 600;
const DEF_STAGE_TIMEOUT_MS = 8000;
const DEFAULT_STEP_MS = 150;

const INITIAL_STAGES: SplashStage[] = [
  { id: "theme", status: "pending" },
  { id: "migrations", status: "pending" },
  { id: "cache", status: "pending" },
  { id: "database", status: "pending" },
  { id: "tabs", status: "pending" },
  { id: "spelling", status: "pending" },
  { id: "index", status: "pending" },
];

function withStatus(
  stages: SplashStage[],
  id: SplashStageId,
  status: SplashStageStatus,
): SplashStage[] {
  return stages.map((stage) => (stage.id === id ? { ...stage, status } : stage));
}

async function defaultCheckDatabase(): Promise<DbCheckResult> {
  const [data, failure] = await attempt(systemApi.getDatabaseStatus());

  if (failure !== null) return { ok: false, message: failure.message, status: null };

  if (!data.ok) return { ok: false, message: data.error ?? "Database check failed", status: data };

  return { ok: true, message: "", status: data };
}

export function useSplashStages(
  tabsReady: boolean,
  options: SplashOptions = {},
): {
  stages: SplashStage[];
  done: boolean;
  dbFailed: boolean;
  dbError: string | null;
  dbStatus: DatabaseStatus | null;
  retryDatabase: () => void;
} {
  const {
    stageTimeoutMs,
    stepMs,
    stages,
    setStages,
    done,
    dbFailed,
    setDbFailed,
    dbError,
    setDbError,
    dbStatus,
    startedAt,
    settled,
    finished,
    timers,
    naps,
    tryFinish,
    runDatabaseCheck,
  } = useLogicPart1({ options });

  const retryDatabase = useCallback<() => void>(() => {
    setDbFailed(false);
    setDbError(null);
    runDatabaseCheck();
  }, [runDatabaseCheck, setDbFailed, setDbError]);

  useEffect(() => {
    startedAt.current = Date.now();
    let disposed = false;

    const settle = (id: GatingKey, status: "done" | "degraded"): void => {
      settled.current[id] = true;
      setStages((current) => withStatus(current, id, status));
    };

    const pace = async (id: GatingKey, status: "done" | "degraded"): Promise<boolean> => {
      if (disposed) return false;
      settle(id, status);
      const nap = sleep(stepMs);
      naps.current.push(nap);
      await nap.done;

      return !disposed;
    };

    const run = async (): Promise<void> => {
      setStages((current) => withStatus(current, "theme", "active"));

      if (!(await pace("theme", "done"))) return;

      if (disposed) return;

      setStages((current) => withStatus(current, "migrations", "active"));
      const [, migrationError] = attemptSync(() => detectMigrations());

      if (migrationError !== null) reportBackgroundError("splash.migrations", migrationError);

      if (!(await pace("migrations", "done"))) return;

      if (disposed) return;

      setStages((current) => withStatus(current, "cache", "active"));
      const ready = await awaitCacheReady(stageTimeoutMs);

      if (disposed) return;

      if (!ready) {
        reportBackgroundError("splash.cache.timeout", new Error("cache warmup timed out"));
      }

      if (!(await pace("cache", ready ? "done" : "degraded"))) return;

      if (disposed) return;

      setStages((current) => withStatus(current, "spelling", "active"));
      const spelled = await awaitSignal(isSpellingReady, onSpellingReady, stageTimeoutMs);

      if (disposed) return;

      if (!spelled) {
        reportBackgroundError("splash.spelling.timeout", new Error("spelling warmup timed out"));
      }

      if (!(await pace("spelling", spelled ? "done" : "degraded"))) return;

      if (disposed) return;

      setStages((current) => withStatus(current, "index", "active"));
      const indexed = await awaitSignal(isIndexReady, onIndexReady, stageTimeoutMs);

      if (disposed) return;

      if (!indexed) {
        reportBackgroundError("splash.index.timeout", new Error("anime index warmup timed out"));
      }
      settle("index", indexed ? "done" : "degraded");
      tryFinish();
    };

    run().catch((error) => reportBackgroundError("splash.boot", error));

    return () => {
      disposed = true;

      for (const nap of naps.current) nap.cancel();
      naps.current = [];

      for (const timer of timers.current) timer.cancel();
      timers.current = [];
    };
  }, [stepMs, stageTimeoutMs, tryFinish, startedAt, setStages, timers, settled, naps]);

  useEffect(() => {
    if (!tabsReady || finished.current) return;
    settled.current.tabs = true;
    setStages((current) => withStatus(current, "tabs", "done"));
    tryFinish();
  }, [tabsReady, tryFinish, finished, settled, setStages]);

  return { stages, done, dbFailed, dbError, dbStatus, retryDatabase };
}

function useLogicPart1({ options }: { options: import("@/types/core/splash").SplashOptions }) {
  const minMs = options.minMs ?? DEFAULT_MIN_MS;
  const stageTimeoutMs = options.stageTimeoutMs ?? DEF_STAGE_TIMEOUT_MS;
  const stepMs = options.stepMs ?? DEFAULT_STEP_MS;
  const checkDatabase = options.checkDatabase ?? defaultCheckDatabase;
  const [stages, setStages] = useState<SplashStage[]>(INITIAL_STAGES);
  const [done, setDone] = useState<boolean>(false);
  const [dbFailed, setDbFailed] = useState<boolean>(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [dbStatus, setDbStatus] = useState<DatabaseStatus | null>(null);
  const startedAt = useRef<number>(0);
  const settled = useRef<Record<GatingKey, boolean>>({
    theme: false,
    migrations: false,
    cache: false,
    database: false,
    tabs: false,
    spelling: false,
    index: false,
  });
  const finished = useRef<boolean>(false);
  const timers = useRef<ScheduledTask[]>([]);
  const naps = useRef<SleepTask[]>([]);
  const dbCheckCleanupRef = useRef<(() => void) | null>(null);
  const checkRef = useRef<() => Promise<DbCheckResult>>(checkDatabase);

  useEffect(() => {
    checkRef.current = checkDatabase;
  });

  const tryFinish = useCallback<() => void>(() => {
    if (finished.current) return;
    const state = settled.current;

    const condition =
      !state.theme ||
      !state.migrations ||
      !state.cache ||
      !state.database ||
      !state.tabs ||
      !state.spelling ||
      !state.index;

    if (condition) {
      return;
    }

    finished.current = true;
    const wait = Math.max(0, minMs - (Date.now() - startedAt.current));
    const timer = scheduleTask("timeout", wait, () => setDone(true));
    timers.current.push(timer);
  }, [minMs]);

  const runDatabaseCheck = useCallback<() => () => void>((): (() => void) => {
    dbCheckCleanupRef.current?.();
    let disposed = false;
    setStages((current) => withStatus(current, "database", "active"));
    checkRef
      .current()
      .then(async (result) => {
        if (disposed) return;

        if (result.ok) {
          setDbStatus(result.status);
          const nap = sleep(stepMs);
          naps.current.push(nap);
          await nap.done;

          if (disposed) return;
          settled.current.database = true;
          setStages((current) => withStatus(current, "database", "done"));
          tryFinish();
        } else {
          setDbError(result.message);
          setDbStatus(result.status);
          setStages((current) => withStatus(current, "database", "degraded"));
          setDbFailed(true);
        }

        return null;
      })
      .catch((error) => {
        if (disposed) return;
        reportBackgroundError("splash.database", error);
        setDbError(isError(error) ? error.message : String(error));
        setStages((current) => withStatus(current, "database", "degraded"));
        setDbFailed(true);
      });
    const cleanup = () => {
      disposed = true;
    };

    dbCheckCleanupRef.current = cleanup;

    return cleanup;
  }, [stepMs, tryFinish]);

  useEffect(() => {
    runDatabaseCheck();

    return () => {
      dbCheckCleanupRef.current?.();
      dbCheckCleanupRef.current = null;
    };
  }, [runDatabaseCheck]);

  return {
    stageTimeoutMs,
    stepMs,
    stages,
    setStages,
    done,
    dbFailed,
    setDbFailed,
    dbError,
    setDbError,
    dbStatus,
    startedAt,
    settled,
    finished,
    timers,
    naps,
    tryFinish,
    runDatabaseCheck,
  };
}
