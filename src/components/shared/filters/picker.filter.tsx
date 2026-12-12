import { useState } from "react";
import type { ReactNode } from "react";

import ChipsRow from "@/components/shared/chips.component";
import { FilterSection } from "@/components/shared/filters/section.filter";
import Combobox from "@/components/ui/combobox.component";
import type { FilterChoice } from "@/components/shared/filters/options.filter";

/**
 * Searchable single-add picker with removable chips, used for genres and tags.
 * `taken` hides ids selected on the paired picker (include vs exclude).
 */
export function FilterListPicker({
  title,
  placeholder,
  options,
  selected,
  taken,
  action,
  onChange,
}: {
  title: string;
  placeholder: string;
  options: readonly FilterChoice[];
  selected: readonly string[];
  taken?: readonly string[];
  action?: ReactNode;
  onChange: (next: string[]) => void;
}) {
  const [pick, setPick] = useState<string>("");
  const blocked = new Set<string>([...selected, ...(taken ?? [])]);
  const available = options
    .filter((option) => !blocked.has(option.id))
    .map((option) => ({ value: option.id, label: option.label }));
  const labelOf = (id: string) => options.find((option) => option.id === id)?.label ?? id;

  return (
    <FilterSection title={title} action={action}>
      <Combobox
        className="w-full"
        value={pick}
        onChange={(value) => {
          if (!value || blocked.has(value)) return;

          onChange([...selected, value]);
          setPick("");
        }}
        placeholder={placeholder}
        options={available}
        indexed
      />
      <ChipsRow
        items={selected.map(labelOf)}
        onRemove={(label) => onChange(selected.filter((id) => labelOf(id) !== label))}
      />
    </FilterSection>
  );
}
