import type { CSSProperties } from "react";
import { CHART_TICK_FONT_SIZE, CHART_TICK_TEXT_CLASS } from "@/config/graphics/chart.ticks.config";
import type { ChartPlot } from "@/types/core/frame.chart";
import type { TickEntry } from "@/types/core/ticks.chart";

const textStyle: CSSProperties | undefined = { textAnchor: "end" };
const styleValue: CSSProperties | undefined = { textAnchor: "start" };

export function ValueAxisLabels({
  plot,
  entries,
  side = "left",
}: {
  plot: ChartPlot;
  entries: readonly TickEntry[];
  side?: "left" | "right" | "bottom";
}) {
  return (
    <>
      {entries.map((entry) => {
        const key = `${side}:${entry.position}:${entry.label}`;
        const common = { className: CHART_TICK_TEXT_CLASS, fontSize: CHART_TICK_FONT_SIZE };

        if (side === "left") {
          return (
            <text
              key={key}
              {...common}
              x={plot.left - 4}
              y={entry.position + 3}
              textAnchor="end"
              style={textStyle}
            >
              {entry.label}
            </text>
          );
        }

        if (side === "right") {
          return (
            <text
              key={key}
              {...common}
              x={plot.left + plot.width + 4}
              y={entry.position + 3}
              textAnchor="start"
              style={styleValue}
            >
              {entry.label}
            </text>
          );
        }

        return (
          <text
            key={key}
            {...common}
            x={entry.position}
            y={plot.top + plot.height + 12}
            textAnchor="middle"
            style={{ textAnchor: "middle" }}
          >
            {entry.label}
          </text>
        );
      })}
    </>
  );
}
