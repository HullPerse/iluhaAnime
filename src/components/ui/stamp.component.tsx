import { cn } from "cn";
import { useId, useMemo } from "react";
import type { CSSProperties } from "react";

import type { StampProps } from "@/types/core/ui";

function Stamp({ children, className }: StampProps) {
  const id = useId();
  const style = useMemo<CSSProperties>(() => ({ filter: `url(#${id})` }), [id]);

  return (
    <span
      className={cn(
        "relative inline-flex -rotate-3 items-center justify-center gap-1.5 border-4 border-current px-3 py-1 text-2xs leading-none font-black tracking-tight uppercase",
        className,
      )}
      style={style}
    >
      <svg className="absolute size-0" aria-hidden="true">
        <defs>
          <filter id={id}>
            <feTurbulence
              type="fractalNoise"
              baseFrequency={0.7}
              numOctaves={3}
              seed={8}
              result="noise"
            />
            <feColorMatrix
              in="noise"
              type="matrix"
              values="0 0 0 0 0
                      0 0 0 0 0
                      0 0 0 0 0
                      0 0 0 9 -3.2"
              result="grain"
            />
            <feComposite in="SourceGraphic" in2="grain" operator="in" />
          </filter>
        </defs>
      </svg>
      {children}
    </span>
  );
}

export { Stamp };
