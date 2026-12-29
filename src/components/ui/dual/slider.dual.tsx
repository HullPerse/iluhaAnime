import type { MouseEvent as ReactMouseEvent } from "react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useDualSliderKeys } from "@/hooks/dual/slider.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { clamp } from "@hullperse/hp_utils/math";

import { DualSliderTrack } from "@/components/ui/dual/track.dual";
import { DualSliderValue } from "@/components/ui/dual/value.dual";

export function DualSlider({
  wheel,
  label,
  min,
  max,
  step,
  value,
  suffix,
  onChange,
}: {
  label?: string;
  min: number;
  max: number;
  step: number;
  value: [number, number];
  suffix?: ReactNode;
  wheel?: boolean;
  onChange: (v: [number, number]) => void;
}) {
  const { t } = useI18n();
  const sliderLabel = label ?? t("common.slider");
  const ref = useRef<HTMLDivElement>(null);
  const [dragTarget, setDragTarget] = useState<"min" | "max" | null>(null);
  const low = ((value[0] - min) / (max - min)) * 100;
  const high = ((value[1] - min) / (max - min)) * 100;

  const setFromClientX = useCallback<(clientX: number, target: "min" | "max") => void>(
    (clientX: number, target: "min" | "max") => {
      if (!ref.current) return;
      const rect = ref.current.getBoundingClientRect();
      const raw = (clientX - rect.left) / rect.width;
      const clamped = clamp(raw, 0, 1);
      const stepped = Math.round((min + clamped * (max - min)) / step) * step;
      const nv = clamp(stepped, min, max);

      if (target === "min") {
        onChange([Math.min(nv, value[1]), value[1]]);
      } else {
        onChange([value[0], Math.max(nv, value[0])]);
      }
    },
    [min, max, step, value, onChange],
  );

  const adjustWheel = useCallback<(e: WheelEvent) => void>(
    (e: WheelEvent) => {
      e.preventDefault();
      const base = e.shiftKey ? step * 10 : step;
      const rect = ref.current?.getBoundingClientRect();

      if (!rect) return;
      const raw = (e.clientX - rect.left) / rect.width;
      const mid = (low + high) / 200;

      if (raw < mid) {
        const amount = base * (e.deltaY > 0 ? 1 : -1);
        onChange([clamp(value[0] + amount, min, value[1]), value[1]]);
      } else {
        const amount = base * (e.deltaY > 0 ? -1 : 1);
        onChange([value[0], clamp(value[1] + amount, value[0], max)]);
      }
    },
    [min, max, step, value, low, high, onChange],
  );

  useEffect(() => {
    if (!wheel) return;
    const el = ref.current;

    if (!el) return;
    el.addEventListener("wheel", adjustWheel, { passive: false });

    return () => el.removeEventListener("wheel", adjustWheel);
  }, [wheel, adjustWheel]);

  useEffect(() => {
    if (!dragTarget) return;
    const onMove = (e: MouseEvent) => setFromClientX(e.clientX, dragTarget);
    const onUp = () => setDragTarget(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("blur", onUp);

    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("blur", onUp);
    };
  }, [dragTarget, setFromClientX]);

  const handleMouseDown = useCallback<(e: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void>(
    (e) => {
      e.preventDefault();
      const rect = ref.current?.getBoundingClientRect();

      if (!rect) return;
      const raw = (e.clientX - rect.left) / rect.width;
      const mid = (low + high) / 200;
      setDragTarget(raw < mid ? "min" : "max");
      setFromClientX(e.clientX, raw < mid ? "min" : "max");
    },
    [ref, low, high, setDragTarget, setFromClientX],
  );
  const handleButtonMouseDown = useCallback<
    (e: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => void
  >(
    (e) => {
      e.stopPropagation();
      setDragTarget("min");
    },
    [setDragTarget],
  );
  const { handleKeyDown, handleButtonKeyDown } = useDualSliderKeys({
    min,
    max,
    step,
    value,
    onChange,
  });

  return (
    <div className="flex items-center gap-1 select-none" role="group" aria-label={sliderLabel}>
      <DualSliderTrack
        label={label}
        sliderRef={ref}
        handleMouseDown={handleMouseDown}
        low={low}
        high={high}
        sliderLabel={sliderLabel}
        min={min}
        max={max}
        value={value}
        suffix={suffix}
        handleButtonMouseDown={handleButtonMouseDown}
        handleKeyDown={handleKeyDown}
        setDragTarget={setDragTarget}
        handleButtonKeyDown={handleButtonKeyDown}
      />
      <DualSliderValue value={value} suffix={suffix} />
    </div>
  );
}
