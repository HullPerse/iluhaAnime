import type { MouseEvent as ReactMouseEvent, UIEvent as ReactUIEvent } from "react";
import { useCallback } from "react";

import type { InputHandlersOptions } from "@/types/search/input/handlers";

export function useInputHandlers({
  backdropRef,
  onScroll,
  props,
  handleSpellClick,
  handleSpellCtxMenu,
}: InputHandlersOptions) {
  const handleScroll = useCallback<(event: ReactUIEvent<HTMLInputElement, UIEvent>) => void>(
    (event) => {
      if (backdropRef.current) {
        backdropRef.current.scrollLeft = event.currentTarget.scrollLeft;
      }
      onScroll?.(event);
    },
    [backdropRef, onScroll],
  );
  const handleClick = useCallback<(event: ReactMouseEvent<HTMLInputElement, MouseEvent>) => void>(
    (event) => {
      if (!handleSpellClick(event)) props.onClick?.(event);
    },
    [handleSpellClick, props],
  );
  const handleContextMenu = useCallback<
    (event: ReactMouseEvent<HTMLInputElement, MouseEvent>) => void
  >(
    (event) => {
      if (!handleSpellCtxMenu(event)) props.onContextMenu?.(event);
    },
    [handleSpellCtxMenu, props],
  );

  return { handleScroll, handleClick, handleContextMenu };
}
