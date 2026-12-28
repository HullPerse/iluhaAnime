import type { CSSProperties } from "react";
import { CHART_TICK_FONT_SIZE, CHART_TICK_TEXT_CLASS } from "@/config/graphics/chart.ticks.config";
import { truncateLabel } from "@/lib/graphics/chart.ticks.utils";
import type { ChartPlot } from "@/types/core/frame.chart";
import type { TickEntry } from "@/types/core/ticks.chart";

const textStyle: CSSProperties | undefined = { textAnchor: "end" };
const styleValue: CSSProperties | undefined = { textAnchor: "middle" };

export function BandAxisLabels({
  plot,
  entries,
  side = "left",
  maxChars = 18,
}: {
  plot: ChartPlot;
  entries: readonly TickEntry[];
  side?: "left" | "bottom";
  maxChars?: number;
}) {
  return (
    <>
      {entries.map((entry) => {
        const label = truncateLabel(entry.label, maxChars);

        if (side === "left") {
          return (
            <text
              key={`left:${entry.position}:${entry.label}`}
              x={plot.left - 6}
              y={entry.position + 3}
              textAnchor="end"
              style={textStyle}
              className={CHART_TICK_TEXT_CLASS}
              fontSize={CHART_TICK_FONT_SIZE}
            >
              {label}
            </text>
          );
        }

        return (
          <text
            key={`bottom:${entry.position}:${entry.label}`}
            x={entry.position}
            y={plot.top + plot.height + 12}
            textAnchor="middle"
            style={styleValue}
            className={CHART_TICK_TEXT_CLASS}
            fontSize={CHART_TICK_FONT_SIZE}
          >
            {label}
          </text>
        );
      })}
    </>
  );
}
