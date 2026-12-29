import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import { suffixText } from "@/lib/core/text/format.utils";
import type { DualSliderTrackProps } from "@/types/ui/dual/slider";

export function DualSliderTrack({
  label,
  sliderRef,
  handleMouseDown,
  low,
  high,
  sliderLabel,
  min,
  value,
  suffix,
  handleButtonMouseDown,
  handleKeyDown,
  max,
  setDragTarget,
  handleButtonKeyDown,
}: DualSliderTrackProps) {
  const { t } = useI18n();

  return (
    <>
      {label && <span className="w-24 shrink-0 text-xs">{label}</span>}
      <div
        ref={sliderRef}
        role="presentation"
        className="windows95-border bg-field relative h-4 flex-1 cursor-pointer"
        onMouseDown={handleMouseDown}
      >
        <div
          className="bg-highlight absolute inset-y-0"
          style={{ left: `${low}%`, right: `${100 - high}%` }}
        />
        <Button
          variant="bare"
          size="none"
          role="slider"
          aria-label={`${sliderLabel} ${t("common.minimum")}`}
          aria-valuemin={min}
          aria-valuemax={value[1]}
          aria-valuenow={value[0]}
          aria-valuetext={`${value[0]}${suffixText(suffix)}`}
          className="bg-primary windows95-active-border absolute top-0 bottom-0 w-3 cursor-pointer"
          style={{ left: `${low}%`, transform: "translateX(-50%)" }}
          onMouseDown={handleButtonMouseDown}
          onKeyDown={handleKeyDown}
        />
        <Button
          variant="bare"
          size="none"
          role="slider"
          aria-label={`${sliderLabel} ${t("common.maximum")}`}
          aria-valuemin={value[0]}
          aria-valuemax={max}
          aria-valuenow={value[1]}
          aria-valuetext={`${value[1]}${suffixText(suffix)}`}
          className="bg-primary windows95-active-border absolute top-0 bottom-0 w-3 cursor-pointer"
          style={{ left: `${high}%`, transform: "translateX(-50%)" }}
          onMouseDown={(e) => {
            e.stopPropagation();
            setDragTarget("max");
          }}
          onKeyDown={handleButtonKeyDown}
        />
      </div>
    </>
  );
}
