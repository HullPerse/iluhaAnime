import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { cn } from "cn";
import { useCallback, useEffect, useRef, useState } from "react";

function PlayerSlider({
  label,
  min,
  max,
  step,
  value,
  format,
  wheel,
  readoutClassName = "w-12",
  onChange,
}: {
  label?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (value: number) => string;
  wheel?: boolean;
  readoutClassName?: string;
  onChange: (value: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragPointer, setDragPointer] = useState<number | null>(null);
  const clamped = Math.max(min, Math.min(max, value));
  const pct = max === min ? 0 : (clamped - min) / (max - min);

  const setFromClientX = useCallback<(clientX: number) => void>(
    (clientX: number) => {
      const element = ref.current;

      if (!element) return;
      const rect = element.getBoundingClientRect();

      if (rect.width === 0) return;
      const raw = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const stepped = Math.round((min + raw * (max - min)) / step) * step;
      const bounded = Math.max(min, Math.min(max, stepped));
      onChange(Number(bounded.toFixed(6)));
    },
    [min, max, step, onChange],
  );

  useEffect(() => {
    if (dragPointer === null) return;
    const element = ref.current;
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== dragPointer) return;
      setFromClientX(event.clientX);
    };
    const onEnd = (event: PointerEvent) => {
      if (event.pointerId !== dragPointer) return;
      setDragPointer(null);
    };
    const onBlur = () => setDragPointer(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      window.removeEventListener("blur", onBlur);

      if (element?.hasPointerCapture?.(dragPointer)) element.releasePointerCapture(dragPointer);
    };
  }, [dragPointer, setFromClientX]);

  useEffect(() => {
    if (!wheel) return;
    const element = ref.current;

    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const amount = (event.shiftKey ? step * 10 : step) * (event.deltaY > 0 ? -1 : 1);
      onChange(Math.max(min, Math.min(max, clamped + amount)));
    };

    element.addEventListener("wheel", onWheel, { passive: false });

    return () => element.removeEventListener("wheel", onWheel);
  }, [wheel, min, max, step, clamped, onChange]);

  const handleKeyDown = useCallback<(event: ReactKeyboardEvent<HTMLDivElement>) => void>(
    (event) => {
      const amount = event.shiftKey ? step * 10 : step;
      const keyMap: Record<string, () => void> = {
        ArrowLeft: () => onChange(Math.max(min, clamped - amount)),
        ArrowDown: () => onChange(Math.max(min, clamped - amount)),
        ArrowRight: () => onChange(Math.min(max, clamped + amount)),
        ArrowUp: () => onChange(Math.min(max, clamped + amount)),
        Home: () => onChange(min),
        End: () => onChange(max),
      };
      const action = keyMap[event.key];

      if (!action) return;
      event.preventDefault();
      action();
    },
    [step, onChange, min, clamped, max],
  );
  const handlePointerDown = useCallback<(event: ReactPointerEvent<HTMLDivElement>) => void>(
    (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.focus();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDragPointer(event.pointerId);
      setFromClientX(event.clientX);
    },
    [setFromClientX],
  );

  return (
    <div className="flex items-center gap-1 select-none">
      {label && <span className="w-40 shrink-0 text-xs">{label}</span>}
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        aria-valuetext={format(clamped)}
        className="windows95-border bg-field relative h-4 flex-1 cursor-pointer touch-none"
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onLostPointerCapture={(event) => {
          setDragPointer((current) => (current === event.pointerId ? null : current));
        }}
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
      <span
        className={cn(
          "inline-flex items-center justify-end text-right tabular-nums",
          readoutClassName,
        )}
      >
        {format(clamped)}
      </span>
    </div>
  );
}

export default PlayerSlider;
