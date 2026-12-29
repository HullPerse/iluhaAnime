import { useChartCursor } from "@/hooks/chart.cursor.hook";
import { niceMax, niceTicks } from "@/lib/core/graphics/scale.utils";
import { tooltipAnnouncement } from "@/lib/graphics/chart.tooltip.utils";
import { clamp } from "@hullperse/hp_utils/math";
import type { ColumnChartProps } from "@/types/core/chart/column";

import { ColumnChartSurface } from "@/components/shared/charts/column/surface.chart";

export function ColumnChart({
  data,
  ariaLabel,
  description,
  formatValue,
  axisFormat = formatValue,
  tooltip,
  activeText,
  onActivate,
  height = 180,
  gap = 2,
  reference,
  band,
  xDomain,
  emptyLabel,
}: ColumnChartProps) {
  const cursor = useChartCursor(data.length, onActivate);
  const maxValue = data.reduce((value, datum) => Math.max(value, datum.value), 0);
  const top = Math.max(1, niceMax(maxValue, 4));
  const ticks = niceTicks(0, top, 4);
  const activeDatum = cursor.active == null ? null : data[cursor.active];
  const tooltipData =
    activeDatum && cursor.active != null ? tooltip?.(activeDatum, cursor.active) : undefined;
  const announcement =
    activeDatum && cursor.active != null
      ? (activeText?.(activeDatum, cursor.active) ??
        (tooltipData ? tooltipAnnouncement(tooltipData) : activeDatum.label))
      : null;

  if (data.length === 0) {
    return (
      <div
        role="group"
        aria-label={ariaLabel}
        className="windows95-border bg-field text-hint windows95-font flex items-center justify-center text-xs"
        style={{ height }}
      >
        {emptyLabel ?? ""}
      </div>
    );
  }

  const domain = xDomain ?? [0, data.length];
  const domainSpan = domain[1] - domain[0];
  const xFor = (value: number) =>
    domainSpan > 0 ? clamp((value - domain[0]) / domainSpan, 0, 1) : 0;

  return (
    <ColumnChartSurface
      height={height}
      gap={gap}
      ariaLabel={ariaLabel}
      description={description}
      data={data}
      band={band}
      reference={reference}
      onActivate={onActivate}
      announcement={announcement}
      cursor={cursor}
      top={top}
      activeDatum={activeDatum}
      ticks={ticks}
      axisFormat={axisFormat}
      domainSpan={domainSpan}
      xFor={xFor}
      tooltipData={tooltipData}
    />
  );
}
