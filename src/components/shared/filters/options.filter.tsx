import type { FilterChoice } from "@/types/core/ui";
import { Checkbox } from "@/components/ui/checkbox.component";
import { RadioGroup } from "@/components/ui/radio/group.radio";
import { Radio } from "@/components/ui/radio/radio.radio";

const GRID_CLASS = "grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-1";

export function FilterOptionGrid<T extends string>({
  options,
  selected,
  multiple = false,
  disabled,
  onToggle,
}: {
  options: readonly FilterChoice<T>[];
  selected: readonly T[];
  multiple?: boolean;
  disabled?: boolean;
  onToggle: (id: T) => void;
}) {
  if (multiple) {
    const selectedIds = new Set(selected);

    return (
      <div className={GRID_CLASS}>
        {options.map((option) => (
          <label
            key={option.id}
            className="windows95-text flex min-w-0 cursor-pointer items-center gap-1 select-none"
          >
            <Checkbox
              checked={selectedIds.has(option.id)}
              onChange={() => onToggle(option.id)}
              disabled={disabled}
              aria-label={option.label}
            />
            <span className="min-w-0 truncate" title={option.label}>
              {option.label}
            </span>
          </label>
        ))}
      </div>
    );
  }

  return (
    <RadioGroup
      value={selected[0] ?? ""}
      onChange={(value) => onToggle(value)}
      disabled={disabled}
      className={GRID_CLASS}
    >
      {options.map((option) => (
        <label
          key={option.id}
          className="windows95-text flex min-w-0 cursor-pointer items-center gap-1 select-none"
        >
          <Radio value={option.id} />
          <span className="min-w-0 truncate" title={option.label}>
            {option.label}
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}
