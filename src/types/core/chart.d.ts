import type { ChartTooltipData } from "@/types/core/tooltip.chart";

export interface ChartDatum {
  key: string;
  label: string;
  value: number;
}

export interface ChartBand {
  from: number;
  to: number;
}

export interface ChartReference {
  value: number;
  label?: string;
}

export interface ChartProps<TDatum extends ChartDatum = ChartDatum> {
  data: readonly TDatum[];
  ariaLabel: string;
  description?: string;
  formatValue: (value: number) => string;
  tooltip?: (datum: TDatum, index: number) => ChartTooltipData;
  activeText?: (datum: TDatum, index: number) => string;
  onActivate?: (index: number) => void;
  emptyLabel?: string;
}
