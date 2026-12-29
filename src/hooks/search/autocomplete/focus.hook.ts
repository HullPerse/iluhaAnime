import type { FocusEvent as ReactFocusEvent } from "react";
import { useCallback } from "react";

import type { AutoFocusOptions } from "@/types/search/autocomplete/input";

export function useAutocompleteFocus({
  setFocused,
  setActiveIndex,
  onBlur,
  setDismissed,
  onFocus,
}: AutoFocusOptions) {
  const handleBlur = useCallback<(event: ReactFocusEvent<HTMLInputElement, Element>) => void>(
    (event) => {
      setFocused(false);
      setActiveIndex(-1);
      onBlur?.(event);
    },
    [setFocused, setActiveIndex, onBlur],
  );
  const handleFocus = useCallback<(event: ReactFocusEvent<HTMLInputElement, Element>) => void>(
    (event) => {
      setFocused(true);
      setDismissed(false);
      onFocus?.(event);
    },
    [setFocused, setDismissed, onFocus],
  );

  return { handleBlur, handleFocus };
}
