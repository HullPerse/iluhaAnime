import { useEffect, useState } from "react";

import { TabLoader } from "@/components/shared/loader/tab.loader";
import { ANILIST_LOADER_TICK_MS, ANILIST_SLOW_SEC } from "@/config/system/loading.config";
import { useI18n } from "@/hooks/i18n.hook";
import { createInterval } from "@hullperse/hp_utils/interval";
import { formatElapsed } from "@/lib/core/text/time.utils";

function AniListLoader({ className }: { className?: string }) {
  const { t } = useI18n();
  const [elapsed, setElapsed] = useState<number>(0);
  useEffect(() => {
    const { cancel } = createInterval(() => setElapsed((prev) => prev + 1), ANILIST_LOADER_TICK_MS);

    return cancel;
  }, []);

  return (
    <TabLoader className={className}>
      <span className="windows95-text text-hint text-xs">{formatElapsed(elapsed, t)}</span>
      {elapsed >= ANILIST_SLOW_SEC && (
        <span className="windows95-text text-hint max-w-64 text-center text-xs">
          {t("anilist.loading.slow")}
        </span>
      )}
    </TabLoader>
  );
}

export default AniListLoader;
