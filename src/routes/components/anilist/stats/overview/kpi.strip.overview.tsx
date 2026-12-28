import { useCallback } from "react";
import { AnimatedNumber } from "@/components/shared/animated.number.component";
import { formatCompact, formatPercent } from "@/lib/graphics/charts.format.utils";
import { formatMeanScore } from "@/lib/anilist/anilist.score.utils";
import { useI18n } from "@/hooks/i18n.hook";
import type { AnilistScoreFormat } from "@/types/anilist/anilist.score";
import type { StatsOverviewModel } from "@/types/anilist/anilist.stats";

import { Kpi } from "@/routes/components/anilist/stats/overview/kpi.overview";

export function KpiStrip({
  model,
  scoreFormat,
}: {
  model: StatsOverviewModel;
  scoreFormat: AnilistScoreFormat;
}) {
  const { t, locale } = useI18n();
  const compact = (value: number) => formatCompact(Math.round(value), locale);

  const handleformat = useCallback<(v: number) => string>(
    (v) => formatMeanScore(v, scoreFormat) ?? "-",
    [scoreFormat],
  );
  const handleFormatPercent = useCallback<(v: number) => string>(
    (v) => formatPercent(v, locale),
    [locale],
  );

  return (
    <div className="flex flex-wrap gap-2">
      <Kpi label={t("anilist.stats.kpi.titles")}>
        <AnimatedNumber value={model.kpi.titles} format={compact} />
      </Kpi>
      <Kpi label={t("anilist.stats.kpi.episodes")}>
        <AnimatedNumber value={model.kpi.episodes} format={compact} />
      </Kpi>
      <Kpi label={t("anilist.stats.kpi.hours")}>
        <AnimatedNumber value={model.kpi.hours} format={compact} />
      </Kpi>
      <Kpi label={t("anilist.stats.kpi.mean")}>
        <AnimatedNumber value={model.kpi.mean} format={handleformat} />
      </Kpi>
      <Kpi label={t("anilist.stats.kpi.completion")}>
        {model.kpi.completionRate == null ? (
          "-"
        ) : (
          <AnimatedNumber value={model.kpi.completionRate} format={handleFormatPercent} />
        )}
      </Kpi>
    </div>
  );
}
