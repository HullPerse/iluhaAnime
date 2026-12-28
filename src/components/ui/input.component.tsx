import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";
import * as React from "react";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <InputPrimitive
        ref={ref}
        autoComplete="off"
        type={type}
        data-slot="input"
        className={cn(
          "windows95-border text-text windows95-text file:bg-primary file:windows95-text file:text-text placeholder:text-hint focus-visible:outline-text disabled:bg-primary disabled:text-hint aria-invalid:border-destructive bg-field min-h-[var(--ui-control-height)] w-full min-w-0 px-1.5 outline-none file:mr-1 file:inline-flex file:h-5 file:px-1 focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted disabled:pointer-events-none disabled:opacity-50",
          className,
        )}
        {...props}
      />
    );
  },
);

export { Input };
