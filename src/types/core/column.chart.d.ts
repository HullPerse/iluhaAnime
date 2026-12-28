import type { ChartBand, ChartProps, ChartReference } from "@/types/core/chart";

export interface ColumnChartProps extends ChartProps {
  axisFormat?: (value: number) => string;
  height?: number;
  gap?: number;
  reference?: ChartReference;
  band?: ChartBand;
  xDomain?: readonly [number, number];
}
