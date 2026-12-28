import type { CSSProperties } from "react";
import type { RadioRootState } from "@base-ui/react/radio";
import { Radio as BaseRadio } from "@base-ui/react/radio";
import { cn } from "cn";

const rootStyle:
  | CSSProperties
  | ((state: RadioRootState) => React.CSSProperties | undefined)
  | undefined = {
  border: "1px solid",
  borderBottomColor: "var(--color-win-highlight)",
  borderLeftColor: "var(--color-win-shadow)",
  borderRightColor: "var(--color-win-highlight)",
  borderTopColor: "var(--color-win-shadow)",
  boxShadow: "inset 1px 1px 0 rgba(0,0,0,0.15)",
};

export function Radio({
  value,
  disabled,
  className,
}: {
  value: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <BaseRadio.Root
      value={value}
      disabled={disabled}
      className={cn(
        "text-text bg-field inline-flex size-(--ui-check-size) shrink-0 items-center justify-center",
        disabled ? "opacity-50" : "cursor-pointer",
        className,
      )}
      style={rootStyle}
    >
      <BaseRadio.Indicator className="bg-text size-1.5 shrink-0" />
    </BaseRadio.Root>
  );
}
