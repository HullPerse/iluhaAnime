import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";
import * as React from "react";
import { isNaN, isNumber, isString } from "@hullperse/hp_utils/is";

import { InputAmount } from "@/components/ui/input/amount.input";
import { InputArrows } from "@/components/ui/input/arrows.input";
import { InputPasswordToggle } from "@/components/ui/input/password.input";
import type { InputProps } from "@/types/core/ui";

function resolveCounter(
  value: string,
  props: Pick<InputProps, "maxLength" | "max" | "min">,
): {
  max: InputProps["maxLength"] | InputProps["max"];
  count: number;
  isOverMax: boolean;
  isUnderMin: boolean;
} {
  const max = isNumber(props.maxLength) ? props.maxLength : props.max;
  const maxNumber = max === undefined ? undefined : Number(max);
  const minNumber = props.min === undefined ? undefined : Number(props.min);
  const count = value.length;

  return {
    max,
    count,
    isOverMax: maxNumber !== undefined && !isNaN(maxNumber) && count > maxNumber,
    isUnderMin: minNumber !== undefined && !isNaN(minNumber) && count < minNumber,
  };
}

function trailingPaddingFor(
  showAmount: boolean,
  showArrows: boolean,
  showPassword: boolean,
): string | undefined {
  const count = Number(showAmount) + Number(showArrows) + Number(showPassword);

  if (count === 0) return undefined;
  if (count >= 2) return showAmount && showPassword ? "pr-16" : "pr-12";

  return "pr-8";
}

const clampValue = (value: string, min: InputProps["min"], max: InputProps["max"]): string => {
  const numeric = Number(value);
  const minNumber = Number(min);
  const maxNumber = Number(max);
  let clamped = value;

  if (!isNaN(minNumber) && numeric < minNumber) clamped = String(minNumber);
  if (!isNaN(maxNumber) && numeric > maxNumber) clamped = String(maxNumber);

  return clamped;
};

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      type,
      value,
      arrows,
      amount,
      onChange,
      onValueChange,
      passwordToggle = true,
      ...props
    },
    ref,
  ) => {
    const [visiblePassword, setVisiblePassword] = React.useState<boolean>(false);
    const inputValue = isString(value) || isNumber(value) ? String(value) : "";
    const counter = resolveCounter(inputValue, props);
    const showAmount = Boolean(amount) && counter.max !== undefined;
    const showArrows = Boolean(arrows) && type === "number";
    const showPassword = type === "password" && passwordToggle;
    const trailingPadding = trailingPaddingFor(showAmount, showArrows, showPassword);
    const hasTrailing = trailingPadding !== undefined;
    const inputType = showPassword && visiblePassword ? "text" : type;

    const handlePasswordToggle = React.useCallback<() => void>(
      () => setVisiblePassword((visible) => !visible),
      [],
    );
    const handleChange = React.useCallback<(event: React.ChangeEvent<HTMLInputElement>) => void>(
      (event) => {
        onValueChange?.(event.currentTarget.value);
        onChange?.(event);
      },
      [onChange, onValueChange],
    );
    const handleArrowStep = React.useCallback<(delta: 1 | -1) => void>(
      (delta) => {
        if (!onValueChange) return;
        const current = Number(inputValue) || 0;
        onValueChange(clampValue(String(current + delta), props.min, props.max));
      },
      [inputValue, onValueChange, props.max, props.min],
    );

    const input = (
      <InputPrimitive
        ref={ref}
        autoComplete="off"
        type={inputType}
        data-slot="input"
        className={cn(
          "windows95-border text-text windows95-text file:bg-primary file:windows95-text file:text-text placeholder:text-hint focus-visible:outline-text disabled:bg-primary disabled:text-hint aria-invalid:border-destructive bg-field min-h-[var(--ui-control-height)] w-full min-w-0 px-1.5 outline-none file:mr-1 file:inline-flex file:h-5 file:px-1 focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted disabled:pointer-events-none disabled:opacity-50",
          trailingPadding,
          className,
        )}
        value={value}
        onChange={handleChange}
        {...props}
      />
    );

    if (!hasTrailing) return input;

    return (
      <div className="relative w-full">
        {input}
        <div className="absolute inset-y-0 right-1 flex items-center gap-1">
          {showAmount && (
            <InputAmount
              count={counter.count}
              isOverMax={counter.isOverMax}
              isUnderMin={counter.isUnderMin}
              max={counter.max}
            />
          )}
          {showArrows && <InputArrows disabled={props.disabled} onStep={handleArrowStep} />}
          {showPassword && (
            <InputPasswordToggle
              visible={visiblePassword}
              disabled={props.disabled}
              onClick={handlePasswordToggle}
            />
          )}
        </div>
      </div>
    );
  },
);

export { Input };
