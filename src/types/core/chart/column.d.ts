import type { bandScale } from "@/lib/core/graphics/scale.utils";
import type { ChartBand, ChartDatum, ChartProps, ChartReference } from "@/types/core/chart";
import type { ChartPlot } from "@/types/core/frame.chart";
import type { ChartTooltipData } from "@/types/core/tooltip.chart";
import type { ChartCursor } from "@/types/graphics/chart.cursor";

export interface ColumnChartProps extends ChartProps {
  axisFormat?: (value: number) => string;
  height?: number;
  gap?: number;
  reference?: ChartReference;
  band?: ChartBand;
  xDomain?: readonly [number, number];
}

export interface ColumnSurfaceProps {
  height: number;
  gap: number;
  ariaLabel: string;
  description: string | undefined;
  data: readonly ChartDatum[];
  band: ChartBand | undefined;
  reference: ChartReference | undefined;
  onActivate: ((index: number) => void) | undefined;
  announcement: string | null;
  cursor: ChartCursor;
  top: number;
  activeDatum: ChartDatum | null;
  ticks: number[];
  axisFormat: (value: number) => string;
  domainSpan: number;
  xFor: (value: number) => number;
  tooltipData: ChartTooltipData | undefined;
}

export interface ColumnBarsProps {
  data: readonly ChartDatum[];
  bands: ReturnType<typeof bandScale>;
  plot: ChartPlot;
  top: number;
  cursor: ChartCursor;
}

export interface ColumnReferenceProps {
  reference: ChartReference | undefined;
  xFor: (value: number) => number;
  plot: ChartPlot;
  domainSpan: number;
}
