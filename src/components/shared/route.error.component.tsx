import type { ErrorComponentProps } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo } from "react";

import { FatalScreen } from "@/components/shared/fatal/screen.fatal";
import { FatalShell } from "@/components/shared/fatal/shell.fatal";
import { toFatalInfo } from "@hullperse/hp_utils/fatalClassify";
import {
  clearFatal,
  isCurrentSessionSafe,
  reportFatal,
  requestSafeMode,
} from "@/lib/core/system/report.utils";
import { readThemeName } from "@/lib/core/fatal/fatal.theme.utils";
import { attemptSync } from "@hullperse/hp_utils/attempt";

export function RouteErrorScreen({ error, reset }: ErrorComponentProps) {
  const fatal = useMemo<ReturnType<typeof toFatalInfo> & { retryCount: number }>(
    () => ({
      ...toFatalInfo(error, {
        scope: "router",
        route: typeof window === "undefined" ? "" : window.location.pathname,
        themeName: readThemeName(),
      }),
      retryCount: 0,
    }),
    [error],
  );

  useEffect(() => {
    reportFatal(fatal);
  }, [fatal]);

  const reload = useCallback<(safe: boolean) => void>((safe: boolean) => {
    if (safe) requestSafeMode();
    clearFatal();
    window.location.reload();
  }, []);

  const handleRetry = () => {
    const [, resetError] = attemptSync(() => reset());

    if (resetError !== null) window.location.reload();
  };

  const handleReload = useCallback<() => void>(() => reload(false), [reload]);
  const handleSafeReload = useCallback<() => void>(() => reload(true), [reload]);

  return (
    <FatalShell>
      <FatalScreen
        info={fatal}
        safe={isCurrentSessionSafe()}
        onReload={handleReload}
        onSafeReload={handleSafeReload}
        onRetry={handleRetry}
      />
    </FatalShell>
  );
}
