import { ditherCacheKey } from "@/lib/graphics/dither.utils";
import type { DitherCacheEntry, DitherEffectOptions } from "@/types/graphics/dither";

export function resolveDitherPaint({
  src,
  effectOptions,
  effectScale,
  capToDisplay,
  canvas,
  displayScale,
  maxLongSide,
  ctx,
}: {
  src: string;
  effectOptions: DitherEffectOptions;
  effectScale: number;
  capToDisplay: boolean | undefined;
  canvas: HTMLCanvasElement;
  displayScale: number;
  maxLongSide: number | undefined;
  ctx: CanvasRenderingContext2D;
}) {
  const keyFor = (scale: number) => ditherCacheKey(src, scale, effectOptions);
  const fitScale = (sourceWidth: number, sourceHeight: number) => {
    let scale = effectScale;

    if (capToDisplay) {
      const boxWidth = canvas.clientWidth;
      const boxHeight = canvas.clientHeight;

      const condition = boxWidth > 0 && boxHeight > 0 && sourceWidth > 0 && sourceHeight > 0;

      if (condition) {
        scale = Math.min(
          scale,
          Math.max(boxWidth / sourceWidth, boxHeight / sourceHeight) * displayScale,
        );
      }
    }

    if (maxLongSide !== undefined && sourceWidth > 0 && sourceHeight > 0) {
      scale = Math.min(scale, maxLongSide / Math.max(sourceWidth, sourceHeight));
    }

    return scale;
  };

  const paintEntry = (entry: DitherCacheEntry) => {
    canvas.width = entry.width;
    canvas.height = entry.height;
    ctx.putImageData(new ImageData(entry.pixels, entry.width, entry.height), 0, 0);
  };

  const image = new Image();
  image.crossOrigin = "anonymous";

  return { keyFor, fitScale, paintEntry, image };
}
