import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "cn";
import type { ComponentProps } from "react";

function Switch({
  className,
  size = "default",
  ...props
}: ComponentProps<typeof SwitchPrimitive.Root> & {
  size?: "sm" | "default";
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "peer group/switch windows95-active-border bg-field focus-visible:outline-text relative inline-flex shrink-0 cursor-pointer items-center p-0.5 outline-none select-none focus-visible:outline-1 focus-visible:outline-offset-0 focus-visible:outline-dotted data-checked:bg-highlight disabled:cursor-default disabled:opacity-50 data-[size=default]:h-5 data-[size=default]:w-9 data-[size=sm]:h-4 data-[size=sm]:w-7",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="windows95-active-border bg-primary pointer-events-none block shrink-0 group-data-[size=default]/switch:size-3 group-data-[size=sm]/switch:size-2.5 group-data-[size=default]/switch:data-checked:translate-x-4 group-data-[size=sm]/switch:data-checked:translate-x-2.5"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
