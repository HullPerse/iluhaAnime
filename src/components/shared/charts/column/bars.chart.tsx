import type { ColumnBarsProps } from "@/types/core/chart/column";

export function ColumnBars({ data, bands, plot, top, cursor }: ColumnBarsProps) {
  return (
    <>
      {data.map((datum, index) => {
        const barWidth = Math.max(1, bands.bandwidth);
        const barHeight = (plot.height * datum.value) / top;
        const isActive = cursor.active === index;

        return (
          <rect
            key={datum.key}
            x={plot.left + bands.position(index)}
            y={plot.top + plot.height - barHeight}
            width={barWidth}
            height={Math.max(0, barHeight)}
            fill="var(--color-secondary)"
            stroke={isActive ? "var(--color-highlight)" : "var(--color-win-shadow)"}
            strokeWidth={1}
            shapeRendering="crispEdges"
          />
        );
      })}
    </>
  );
}
