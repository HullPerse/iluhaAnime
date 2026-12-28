import { cn } from "cn";

import type { FieldProps } from "@/types/core/ui";

function Field({ label, htmlFor, error, hint, children, className }: FieldProps) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label htmlFor={htmlFor} className="windows95-text text-text text-xs font-bold uppercase">
        {label}
      </label>
      {children}
      <div
        aria-live="polite"
        className={cn(
          "windows95-text h-4 overflow-hidden text-2xs leading-4 truncate",
          error ? "text-destructive" : "text-hint",
        )}
      >
        {error ?? hint}
      </div>
    </div>
  );
}

export { Field };
