import { Tooltip } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";

type HintSide = "top" | "bottom" | "left" | "right";

export function Hint({
  label,
  children,
  side = "bottom",
  align = "center",
  delay,
}: {
  label: string;
  children: ReactElement;
  side?: HintSide;
  align?: "start" | "center" | "end";
  delay?: number;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={delay} aria-label={label} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner
          className="z-(--z-toast) outline-none"
          side={side}
          align={align}
          sideOffset={4}
          collisionPadding={8}
        >
          <Tooltip.Popup className="windows95-active-border bg-field windows95-text text-text max-w-64 px-1.5 py-0.5 text-xs leading-snug outline-none">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function TooltipPacer({ children }: { children: ReactNode }) {
  return (
    <Tooltip.Provider delay={300} closeDelay={0} timeout={400}>
      {children}
    </Tooltip.Provider>
  );
}
