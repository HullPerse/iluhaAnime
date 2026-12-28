import type { ChangeEvent } from "react";
import { useCallback } from "react";

export function ColorInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const handleChange = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((event) => onChange(event.target.value), [onChange]);

  return (
    <input
      type="color"
      aria-label={label}
      className="windows95-border bg-field h-5 w-12 cursor-pointer p-0"
      value={value}
      onChange={handleChange}
    />
  );
}
