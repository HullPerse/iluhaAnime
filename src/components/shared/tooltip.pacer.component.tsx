import { Tooltip } from "@base-ui/react/tooltip";
import type { ReactNode } from "react";

export function TooltipPacer({ children }: { children: ReactNode }) {
  return (
    <Tooltip.Provider delay={300} closeDelay={0} timeout={400}>
      {children}
    </Tooltip.Provider>
  );
}
