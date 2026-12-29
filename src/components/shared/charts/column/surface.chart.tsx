import { ChartFrame } from "@/components/shared/charts/frame.chart";
import { ColumnBars } from "@/components/shared/charts/column/bars.chart";
import { ColumnReferenceLine } from "@/components/shared/charts/column/reference.chart";
import { BandAxisLabels } from "@/components/shared/charts/ticks/band.axis.ticks";
import { ChartGrid } from "@/components/shared/charts/ticks/grid.ticks";
import { ValueAxisLabels } from "@/components/shared/charts/ticks/value.axis.ticks";
import { SvgChartTooltip } from "@/components/shared/charts/tooltip.chart";
import { CHART_LAYOUT } from "@/config/graphics/palette.config";
import { bandScale } from "@/lib/core/graphics/scale.utils";
import { nearestIndex } from "@/lib/core/player/geometry.utils";
import type { ColumnSurfaceProps } from "@/types/core/chart/column";

export function ColumnChartSurface({
  height,
  gap,
  ariaLabel,
  description,
  data,
  band,
  reference,
  onActivate,
  announcement,
  cursor,
  top,
  activeDatum,
  ticks,
  axisFormat,
  domainSpan,
  xFor,
  tooltipData,
}: ColumnSurfaceProps) {
  return (
    <ChartFrame
      height={height}
      ariaLabel={ariaLabel}
      description={description}
      announcement={announcement}
      interactive
      margin={{
        left: CHART_LAYOUT.valueAxisGutter,
        right: 6,
        top: 10,
        bottom: CHART_LAYOUT.bottomAxisGutter,
      }}
      onKeyDown={cursor.handleKeyDown}
      onFocus={cursor.handleFocus}
      onBlur={cursor.handleBlur}
    >
      {(plot) => {
        const bands = bandScale(data.length, plot.width, gap);
        const centers = data.map((_, index) => plot.left + bands.center(index));
        const hitCenters = data.map((_, index) => bands.center(index));
        const valueY = (value: number) => plot.top + plot.height - (plot.height * value) / top;
        const tickStep = Math.max(
          1,
          Math.ceil(data.length / Math.max(1, Math.floor(plot.width / 40))),
        );
        const labelEntries = data
          .map((datum, index) => ({ position: centers[index], label: datum.label, index }))
          .filter((entry) => entry.index % tickStep === 0 || entry.index === data.length - 1);
        const activeCenter = cursor.active == null ? 0 : centers[cursor.active];
        const activeTop = activeDatum == null ? 0 : valueY(activeDatum.value);

        return (
          <>
            <ChartGrid
              plot={plot}
              positions={ticks.map((tick) => valueY(tick))}
              orientation="horizontal"
            />
            <ValueAxisLabels
              plot={plot}
              entries={ticks.map((tick) => ({ position: valueY(tick), label: axisFormat(tick) }))}
              side="left"
            />
            {band && domainSpan > 0 && (
              <rect
                x={plot.left + xFor(band.from) * plot.width}
                y={plot.top}
                width={Math.max(1, (xFor(band.to) - xFor(band.from)) * plot.width)}
                height={plot.height}
                fill="var(--color-secondary)"
                fillOpacity={0.1}
              />
            )}
            <ColumnBars data={data} bands={bands} plot={plot} top={top} cursor={cursor} />
            <ColumnReferenceLine
              reference={reference}
              xFor={xFor}
              plot={plot}
              domainSpan={domainSpan}
            />
            <BandAxisLabels plot={plot} entries={labelEntries} side="bottom" maxChars={6} />
            {tooltipData && activeDatum && (
              <SvgChartTooltip
                x={activeCenter}
                y={activeTop < 44 ? activeTop + 12 : activeTop}
                data={tooltipData}
                plot={plot}
                placement={activeTop < 44 ? "below" : "above"}
              />
            )}
            <rect
              x={plot.left}
              y={plot.top}
              width={plot.width}
              height={plot.height}
              fill="transparent"
              onPointerMove={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                const x = event.clientX - rect.left;

                cursor.setActive(nearestIndex(hitCenters, x));
              }}
              onPointerLeave={cursor.handlePointerLeave}
              onClick={() => {
                if (cursor.active != null) onActivate?.(cursor.active);
              }}
            />
          </>
        );
      }}
    </ChartFrame>
  );
}
