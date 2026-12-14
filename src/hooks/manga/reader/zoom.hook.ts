import { useEffect } from "react";
import type { RefObject } from "react";
import { patchSettings, settingsAtoms } from "@/store/settings.store";

export function useReaderZoomShortcuts(
  dialogRef: RefObject<HTMLDialogElement | null>,
  text = false
) {
  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;
    const setZoom = (value: number) => {
      if (text) patchSettings({ novelReader: { ...settingsAtoms.novelReader.get(), size: value } });
      else patchSettings({ mangaReaderZoom: value });
    };

    const changeZoom = (direction: number) => {
      const current = text
        ? settingsAtoms.novelReader.get().size
        : settingsAtoms.mangaReaderZoom.get();
      const next = text
        ? Math.min(36, Math.max(14, current + 2 * direction))
        : Math.min(200, Math.max(50, Math.round(current + 10 * direction)));

      if (next !== current) setZoom(next);
    };

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      changeZoom(event.deltaY < 0 ? 1 : -1);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey) return;

      if (event.key === "0") {
        event.preventDefault();
        setZoom(text ? 20 : 100);

        return;
      }

      const zoomIn = event.key === "+" || event.key === "=";
      const zoomOut = event.key === "-" || event.key === "_";

      if (!zoomIn && !zoomOut) return;
      event.preventDefault();
      changeZoom(zoomIn ? 1 : -1);
    };

    dialog.addEventListener("wheel", onWheel, { passive: false });
    dialog.addEventListener("keydown", onKeyDown, true);

    return () => {
      dialog.removeEventListener("wheel", onWheel);
      dialog.removeEventListener("keydown", onKeyDown, true);
    };
  }, [dialogRef, text]);
}
