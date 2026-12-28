import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { suffixText } from "@/lib/core/text/format.utils";
import { clamp } from "@hullperse/hp_utils/math";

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
  const handleKeyDown = useCallback<(e: ReactKeyboardEvent<HTMLButtonElement>) => void>(
    (e) => {
      const amount = e.shiftKey ? step * 10 : step;
      const keyMap: Record<string, () => void> = {
        ArrowLeft: () => onChange([Math.max(min, value[0] - amount), value[1]]),
        ArrowDown: () => onChange([Math.max(min, value[0] - amount), value[1]]),
        ArrowRight: () => onChange([Math.min(value[1], value[0] + amount), value[1]]),
        ArrowUp: () => onChange([Math.min(value[1], value[0] + amount), value[1]]),
        Home: () => onChange([min, value[1]]),
      };
      const keyAction = keyMap[e.key];

      if (!keyAction) return;
      e.preventDefault();
      keyAction();
    },
    [step, onChange, min, value],
  );
  const handleButtonKeyDown = useCallback<(e: ReactKeyboardEvent<HTMLButtonElement>) => void>(
    (e) => {
      const amount = e.shiftKey ? step * 10 : step;
      const keyMap: Record<string, () => void> = {
        ArrowLeft: () => onChange([value[0], Math.max(value[0], value[1] - amount)]),
        ArrowDown: () => onChange([value[0], Math.max(value[0], value[1] - amount)]),
        ArrowRight: () => onChange([value[0], Math.min(max, value[1] + amount)]),
        ArrowUp: () => onChange([value[0], Math.min(max, value[1] + amount)]),
        End: () => onChange([value[0], max]),
      };
      const keyAction = keyMap[e.key];

      if (!keyAction) return;
      e.preventDefault();
      keyAction();
    },
    [step, onChange, value, max],
  );

  return (
    <div className="flex items-center gap-1 select-none" role="group" aria-label={sliderLabel}>
      <renderParts.part1
        label={label}
        ref={ref}
        handleMouseDown={handleMouseDown}
        low={low}
        high={high}
        sliderLabel={sliderLabel}
        t={t}
        min={min}
        value={value}
        suffix={suffix}
        handleButtonMouseDown={handleButtonMouseDown}
        handleKeyDown={handleKeyDown}
        max={max}
        setDragTarget={setDragTarget}
        handleButtonKeyDown={handleButtonKeyDown}
      />
      <renderParts.part2 value={value} suffix={suffix} />
    </div>
  );
}

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  label,
  ref,
  handleMouseDown,
  low,
  high,
  sliderLabel,
  t,
  min,
  value,
  suffix,
  handleButtonMouseDown,
  handleKeyDown,
  max,
  setDragTarget,
  handleButtonKeyDown,
}: {
  label: string | undefined;
  ref: React.RefObject<HTMLDivElement | null>;
  handleMouseDown: (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
  low: number;
  high: number;
  sliderLabel: string;
  t: ReturnType<typeof useI18n>["t"];
  min: number;
  value: [number, number];
  suffix: React.ReactNode;
  handleButtonMouseDown: (e: React.MouseEvent<HTMLButtonElement, MouseEvent>) => void;
  handleKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  max: number;
  setDragTarget: React.Dispatch<React.SetStateAction<"max" | "min" | null>>;
  handleButtonKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
}) {
  return (
    <>
      {label && <span className="w-24 shrink-0 text-xs">{label}</span>}
      <div
        ref={ref}
        role="presentation"
        className="windows95-border bg-field relative h-4 flex-1 cursor-pointer"
        onMouseDown={handleMouseDown}
      >
        <div
          className="bg-highlight absolute inset-y-0"
          style={{ left: `${low}%`, right: `${100 - high}%` }}
        />
        <button
          type="button"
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
        <button
          type="button"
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

function renderPart2({ value, suffix }: { value: [number, number]; suffix: React.ReactNode }) {
  return (
    <span className="inline-flex w-18 max-w-18 min-w-18 items-center justify-end gap-0.5 text-right text-xs tabular-nums">
      {value[0]}
      {suffix} - {value[1]}
      {suffix}
    </span>
  );
}
