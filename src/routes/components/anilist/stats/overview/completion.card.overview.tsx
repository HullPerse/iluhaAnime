import { BarChart } from "@/components/shared/charts/bar.chart";
import { useI18n } from "@/hooks/i18n.hook";
import { formatPercent } from "@/lib/graphics/charts.format.utils";
import { statsTooltipRow } from "@/lib/anilist/stats.tooltip.utils";
import type { StatsOverviewModel } from "@/types/anilist/anilist.stats";

import { StatsCard } from "@/routes/components/anilist/stats/card.stats";

export function CompletionCard({ model }: { model: StatsOverviewModel }) {
  const { t, locale } = useI18n();

  return (
    <StatsCard title={t("anilist.stats.completion")}>
      <BarChart
        data={model.completion.map((row) => ({
          key: row.genre,
          label: row.genre,
          value: row.rate,
        }))}
        ariaLabel={t("anilist.stats.completion")}
        formatValue={(value) => formatPercent(value, locale)}
        tooltip={(datum, index) => {
          const row = model.completion[index];

          return {
            title: datum.label,
            rows: [
              statsTooltipRow(row?.started ?? 0, t("anilist.stats.tooltip.started"), locale),
              statsTooltipRow(row?.completed ?? 0, t("anilist.stats.tooltip.completed"), locale),
            ],
          };
        }}
        emptyLabel={t("anilist.stats.completion.empty")}
      />
    </StatsCard>
  );
}
