import { Button as ButtonPrimitive } from "@base-ui/react/button";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Hint } from "@/components/ui/tooltip.component";
import { buttonVariants } from "@/config/ui/button.config";
import { useCell } from "@hullperse/hp_utils/react";
import { settingsAtoms } from "@/store/settings.store";

function Button({
  className,
  variant = "default",
  size = "default",
  rendered = true,
  type = "button",
  loading = false,
  disabled,
  hint,
  children,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    rendered?: boolean;
    loading?: boolean;
    hint?: string;
  }) {
  const buttonPressEffect = useCell(settingsAtoms.buttonPressEffect);
  const isLoading = loading === true;

  if (!rendered) return null;

  const button = (
    <ButtonPrimitive
      data-slot="button"
      type={type}
      className={cn(
        buttonVariants({ size, variant }),
        buttonPressEffect && "active:translate-x-px active:translate-y-px",
        isLoading && "relative",
        className,
      )}
      {...props}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
    >
      {isLoading ? (
        <>
          <span className="contents invisible" aria-hidden>
            {children}
          </span>
          <span className="sr-only">{children}</span>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <SmallLoader inheritSize className="size-[1em]" />
          </span>
        </>
      ) : (
        children
      )}
    </ButtonPrimitive>
  );

  if (!hint) return button;

  return <Hint label={hint}>{button}</Hint>;
}

export { Button };
