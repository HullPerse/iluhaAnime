import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useCallback } from "react";

import type { DualSliderKeyProps } from "@/types/ui/dual/slider";

export function useDualSliderKeys({ min, max, step, value, onChange }: DualSliderKeyProps) {
  const handleKeyDown = useCallback<(e: ReactKeyboardEvent<HTMLButtonElement>) => void>(
    (e) => {
      const amount = e.shiftKey ? step * 10 : step;
      const keyMap: Record<string, () => void> = {
        ArrowLeft: () => onChange([Math.max(min, value[0] - amount), value[1]]),
        ArrowDown: () => onChange([Math.max(min, value[0] - amount), value[1]]),
        ArrowRight: () => onChange([Math.min(value[1], value[0] + amount), value[1]]),
        ArrowUp: () => onChange([Math.min(value[1], value[0] + amount), value[1]]),
        Home: () => onChange([min, value[1]]),
      };
      const keyAction = keyMap[e.key];

      if (!keyAction) return;
      e.preventDefault();
      keyAction();
    },
    [step, onChange, min, value],
  );
  const handleButtonKeyDown = useCallback<(e: ReactKeyboardEvent<HTMLButtonElement>) => void>(
    (e) => {
      const amount = e.shiftKey ? step * 10 : step;
      const keyMap: Record<string, () => void> = {
        ArrowLeft: () => onChange([value[0], Math.max(value[0], value[1] - amount)]),
        ArrowDown: () => onChange([value[0], Math.max(value[0], value[1] - amount)]),
        ArrowRight: () => onChange([value[0], Math.min(max, value[1] + amount)]),
        ArrowUp: () => onChange([value[0], Math.min(max, value[1] + amount)]),
        End: () => onChange([value[0], max]),
      };
      const keyAction = keyMap[e.key];

      if (!keyAction) return;
      e.preventDefault();
      keyAction();
    },
    [step, onChange, value, max],
  );

  return { handleKeyDown, handleButtonKeyDown };
}
