import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useI18n } from "@/hooks/i18n.hook";
import { suffixText } from "@/lib/core/text/format.utils";
import { clamp } from "@hullperse/hp_utils/math";

function Slider({
  wheel,
  label,
  min,
  max,
  step,
  value,
  suffix,
  disabled,
  onChange,
}: {
  label?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  suffix?: ReactNode;
  wheel?: boolean;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<boolean>(false);
  const interactive = disabled !== true;
  const clamped = clamp(value, min, max);
  const pct = (clamped - min) / (max - min);

  const setFromClientX = useCallback<(clientX: number) => void>(
    (clientX: number) => {
      if (!ref.current) return;
      const rect = ref.current.getBoundingClientRect();
      const raw = (clientX - rect.left) / rect.width;
      const clamped = clamp(raw, 0, 1);
      const stepped = Math.round((min + clamped * (max - min)) / step) * step;
      onChange(clamp(stepped, min, max));
    },
    [min, max, step, onChange],
  );

  const adjustWheel = useCallback<(e: WheelEvent) => void>(
    (e: WheelEvent) => {
      e.preventDefault();
      const amount = (e.shiftKey ? step * 10 : step) * (e.deltaY > 0 ? -1 : 1);
      onChange(clamp(clamped + amount, min, max));
    },
    [min, max, step, clamped, onChange],
  );

  useEffect(() => {
    if (!wheel || !interactive) return;
    const el = ref.current;

    if (!el) return;
    el.addEventListener("wheel", adjustWheel, { passive: false });

    return () => el.removeEventListener("wheel", adjustWheel);
  }, [wheel, interactive, adjustWheel]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => setFromClientX(e.clientX);
    const onUp = () => setDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("blur", onUp);

    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("blur", onUp);
    };
  }, [dragging, setFromClientX]);

  return (
    <div className="flex items-center gap-1 select-none">
      {label && <span className="w-24 shrink-0 text-xs">{label}</span>}
      <div
        ref={ref}
        role="slider"
        tabIndex={interactive ? 0 : -1}
        aria-label={label ?? t("common.slider")}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        aria-valuetext={`${clamped}${suffixText(suffix)}`}
        aria-disabled={interactive ? undefined : true}
        className={`windows95-border bg-field relative h-4 flex-1 ${interactive ? "cursor-pointer" : "cursor-default opacity-50"}`}
        onKeyDown={
          interactive
            ? (e) => {
                const amount = e.shiftKey ? step * 10 : step;

                const keyMap: Record<string, () => void> = {
                  ArrowLeft: () => onChange(Math.max(min, clamped - amount)),
                  ArrowDown: () => onChange(Math.max(min, clamped - amount)),
                  ArrowRight: () => onChange(Math.min(max, clamped + amount)),
                  ArrowUp: () => onChange(Math.min(max, clamped + amount)),
                  Home: () => onChange(min),
                  End: () => onChange(max),
                };

                const keyAction = keyMap[e.key];

                if (!keyAction) return;

                e.preventDefault();
                keyAction();
              }
            : undefined
        }
        onMouseDown={
          interactive
            ? (e) => {
                e.preventDefault();
                e.currentTarget.focus();
                setDragging(true);
                setFromClientX(e.clientX);
              }
            : undefined
        }
      >
        <div
          className="bg-highlight absolute inset-y-0 left-0"
          style={{ width: `${pct * 100}%` }}
        />
        <div
          className="bg-primary windows95-active-border pointer-events-none absolute top-0 bottom-0 w-2"
          style={{ left: `${pct * 100}%`, transform: "translateX(-50%)" }}
        />
      </div>
      <span className="inline-flex w-10 items-center justify-end gap-0.5 text-right tabular-nums">
        {Number(clamped.toFixed(2))}
        {suffix}
      </span>
    </div>
  );
}

export default Slider;
