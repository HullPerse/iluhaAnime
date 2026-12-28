import { useEffect, useEffectEvent } from "react";
import type { RefObject } from "react";

export function useReaderHistControls(
  ref: RefObject<HTMLDialogElement | null>,
  blocked: boolean,
  onMove: (delta: number) => void,
) {
  const move = useEffectEvent<(delta: number) => void>(onMove);
  useEffect(() => {
    const node = ref.current;

    if (!node) return;
    const key = (event: KeyboardEvent) => {
      const condition = !event.shiftKey || event.ctrlKey || event.altKey || blocked;

      if (condition) return;

      if (event.code !== "ArrowLeft" && event.code !== "ArrowRight") return;

      const condition2 = (event.target as HTMLElement).closest(
        'input,textarea,select,[role="combobox"],[role="listbox"],[contenteditable=true],[role=dialog],[role=menu]',
      );

      if (condition2) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      move(event.code === "ArrowLeft" ? -1 : 1);
    };

    const mouse = (event: MouseEvent) => {
      if (event.button !== 3 && event.button !== 4) return;
      event.preventDefault();
      event.stopPropagation();

      if ((event.target as HTMLElement).closest("[role=dialog],[role=menu]")) return;

      if (!blocked) {
        if (event.type === "mouseup") move(event.button === 3 ? -1 : 1);
      }
    };

    node.addEventListener("keydown", key, true);
    node.addEventListener("mouseup", mouse, true);
    node.addEventListener("mousedown", mouse, true);
    node.addEventListener("auxclick", mouse, true);

    return () => {
      node.removeEventListener("keydown", key, true);
      node.removeEventListener("mouseup", mouse, true);
      node.removeEventListener("mousedown", mouse, true);
      node.removeEventListener("auxclick", mouse, true);
    };
  }, [ref, blocked]);
}
