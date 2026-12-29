import { useEffect } from "react";

import { CROP_ZOOM_STEP } from "@/config/graphics/screenshot.config";
import { paintAnnotations, paintBlurMask } from "@/lib/core/graphics/annotation.draw.utils";
import { hasBlur, hasInk, withDraft } from "@/lib/core/graphics/annotation.utils";
import { zoomAtPoint } from "@/lib/core/graphics/crop.utils";
import { paintOffscreen } from "@/lib/graphics/screenshot.paint.utils";
import type { ShotLayersData } from "@/types/core/screenshot";
import type { StagePaintOptions } from "@/types/ui/screenshot/stage";

export function useStagePaint({
  containerRef,
  onScaleChange,
  bounds,
  scale,
  maskRef,
  inkRef,
  paintedItems,
  draft,
  family,
  items,
  editor,
  inputRef,
  handleRef,
  blurSigma,
  surfaceRef,
}: StagePaintOptions) {
  useEffect(() => {
    const element = containerRef.current;

    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const current = {
        width: rect.width || element.clientWidth,
        height: rect.height || element.clientHeight,
      };
      const factor = event.deltaY < 0 ? CROP_ZOOM_STEP : 1 / CROP_ZOOM_STEP;
      onScaleChange(
        zoomAtPoint(bounds, current, scale.zoom, scale.pan, factor, {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        }),
      );
    };

    element.addEventListener("wheel", handleWheel, { passive: false });

    return () => element.removeEventListener("wheel", handleWheel);
  }, [bounds, onScaleChange, scale.pan, scale.zoom, containerRef]);

  useEffect(() => {
    if (!maskRef.current) maskRef.current = document.createElement("canvas");
    const mask = maskRef.current;
    mask.width = bounds.width;
    mask.height = bounds.height;
  }, [bounds.height, bounds.width, maskRef]);

  useEffect(() => {
    paintAnnotations(
      inkRef.current?.getContext("2d") ?? null,
      withDraft(paintedItems, draft),
      family,
      draft?.id ?? null,
    );
  }, [draft, family, paintedItems, inkRef]);

  useEffect(() => {
    if (editor) inputRef.current?.focus();
  }, [editor, inputRef]);

  useEffect(() => {
    if (typeof handleRef === "function" || !handleRef) return;
    handleRef.current = {
      layers: () => {
        const payload: ShotLayersData = {};

        if (hasInk(items)) {
          payload.drawing = paintOffscreen(bounds, (context) =>
            paintAnnotations(context, items, family),
          );
        }

        if (hasBlur(items)) {
          const mask = paintOffscreen(bounds, (context) => paintBlurMask(context, items));

          if (mask) payload.blur = { mask, sigma: blurSigma };
        }

        return payload.drawing || payload.blur ? payload : null;
      },
    };
  }, [blurSigma, bounds, family, handleRef, items]);

  const grabPointer = (pointerId: number) => {
    surfaceRef.current?.setPointerCapture?.(pointerId);
  };

  return { grabPointer };
}
