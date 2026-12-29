import type { DualSliderValueProps } from "@/types/ui/dual/slider";

export function DualSliderValue({ value, suffix }: DualSliderValueProps) {
  return (
    <span className="inline-flex w-18 max-w-18 min-w-18 items-center justify-end gap-0.5 text-right text-xs tabular-nums">
      {value[0]}
      {suffix} - {value[1]}
      {suffix}
    </span>
  );
}
