import { Popover } from "@base-ui/react/popover";
import { useCallback, useState } from "react";

import { ColorPicker } from "@/components/ui/color/picker.color";

export function ColorPickerTrigger({
  value,
  onChange,
  label,
  container,
}: {
  value: string;
  onChange: (hex: string) => void;
  label?: string;
  container?: HTMLElement | null;
}) {
  const [open, setOpen] = useState<boolean>(false);

  const handleConfirm = useCallback<(hex: string) => void>(
    (hex) => {
      onChange(hex);
      setOpen(false);
    },
    [onChange, setOpen],
  );
  const handleSetOpen = useCallback<() => void>(() => setOpen(false), [setOpen]);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        type="button"
        aria-label={label}
        title={label}
        className="windows95-border h-6 min-h-(--ui-control-height) w-10 cursor-pointer"
        style={{ background: value }}
      />
      <Popover.Portal container={container ?? undefined}>
        <Popover.Positioner
          className="z-(--z-dialog) outline-none"
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={12}
        >
          <Popover.Popup className="outline-none">
            <ColorPicker value={value} onConfirm={handleConfirm} onCancel={handleSetOpen} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
