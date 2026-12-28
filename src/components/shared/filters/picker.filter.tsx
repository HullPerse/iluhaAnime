import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";

import ChipsRow from "@/components/shared/chips.component";
import { FilterSection } from "@/components/shared/filters/section.filter";
import Combobox from "@/components/ui/combobox.component";
import type { FilterChoice } from "@/types/core/ui";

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
  const blocked = useMemo<Set<string>>(
    () => new Set([...selected, ...(taken ?? [])]),
    [selected, taken],
  );
  const available = options
    .filter((option) => !blocked.has(option.id))
    .map((option) => ({ value: option.id, label: option.label }));
  const labelOf = useCallback<(id: string) => string>(
    (id: string) => options.find((option) => option.id === id)?.label ?? id,
    [options],
  );

  const handleChange = useCallback<(value: string) => void>(
    (value) => {
      if (!value || blocked.has(value)) return;

      onChange([...selected, value]);
      setPick("");
    },
    [blocked, onChange, selected, setPick],
  );
  const handleRemove = useCallback<(label: string) => void>(
    (label) => onChange(selected.filter((id) => labelOf(id) !== label)),
    [onChange, selected, labelOf],
  );

  return (
    <FilterSection title={title} action={action}>
      <Combobox
        className="w-full"
        value={pick}
        onChange={handleChange}
        placeholder={placeholder}
        options={available}
        indexed
      />
      <ChipsRow items={selected.map(labelOf)} onRemove={handleRemove} />
    </FilterSection>
  );
}
