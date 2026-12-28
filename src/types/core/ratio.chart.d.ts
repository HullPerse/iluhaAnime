import type { ChartDatum, ChartProps } from "@/types/core/chart";

export interface RatioDatum extends ChartDatum {
  color?: string;
}

export type RatioChartProps = ChartProps<RatioDatum>;
