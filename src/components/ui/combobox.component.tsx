import type { ComboboxProps } from "@/types/core/ui";

import Select from "@/components/ui/select.component";

function Combobox<T extends string = string>(props: ComboboxProps<T>) {
  return <Select {...props} searchable />;
}

export default Combobox;
