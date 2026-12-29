import { useState } from "react";
import { attemptSync } from "@hullperse/hp_utils/attempt";

import { useI18n } from "@/hooks/i18n.hook";
import { showError } from "@/lib/core/ui/notification.utils";
import {
  PALETTE_MAX_COLORS,
  PALETTE_MIN_COLORS,
  extractPalette,
} from "@/lib/graphics/dither.utils";
import type { DitherEffectOptions, DitherRGB } from "@/types/graphics/dither";

export function usePaletteExtraction({
  options,
  src,
  t,
  onPalette,
}: {
  options: DitherEffectOptions;
  src: string;
  t: ReturnType<typeof useI18n>["t"];
  onPalette: (partial: Partial<DitherEffectOptions>) => void;
}) {
  const [extracting, setExtracting] = useState<boolean>(false);

  const extractFromImage = () => {
    if (extracting) return;
    setExtracting(true);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const [, error] = attemptSync(() => {
        const ratio = Math.min(1, 64 / Math.max(1, img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        if (!ctx) throw new Error("2d context unavailable");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const palette: DitherRGB[] = extractPalette(
          pixels,
          Math.max(PALETTE_MIN_COLORS, Math.min(PALETTE_MAX_COLORS, options.palette.length)),
        );

        if (palette.length === 0) throw new Error("no colors extracted");
        onPalette({ palette });
      });

      if (error) showError(t("common.error"), t("search.dither.palette.extract.error"));
      setExtracting(false);
    };

    img.onerror = () => {
      setExtracting(false);
      showError(t("common.error"), t("search.dither.palette.extract.error"));
    };

    img.src = src;
  };

  return { extracting, extractFromImage };
}
