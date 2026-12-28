import type { ReactNode } from "react";

import { FilterSection } from "@/components/shared/filters/section.filter";
import { DualSlider } from "@/components/ui/dual.slider.component";

export function FilterRange({
  title,
  min,
  max,
  step,
  value,
  suffix,
  onChange,
}: {
  title: string;
  min: number;
  max: number;
  step: number;
  value: [number, number];
  suffix?: ReactNode;
  onChange: (next: [number, number]) => void;
}) {
  return (
    <FilterSection title={title}>
      <DualSlider
        wheel
        min={min}
        max={max}
        step={step}
        value={value}
        suffix={suffix}
        onChange={onChange}
      />
    </FilterSection>
  );
}
