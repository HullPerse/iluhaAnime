import type { Dispatch, RefObject, SetStateAction } from "react";

import { scheduleTask } from "@hullperse/hp_utils/shared";
import { attempt } from "@hullperse/hp_utils/attempt";
import type { ScheduledTask } from "@/types/core/shared";
import { resolveDitherPaint } from "@/lib/graphics/dither/paint.utils";
import { processDitherSource } from "@/lib/graphics/dither/process.utils";
import { createDitherReporter } from "@/lib/graphics/dither/report.utils";
import {
  ditherCacheGeneration,
  ditherDecodeCache,
  ditherRenderCache,
} from "@/lib/graphics/dither.utils";
import type { WeightedLruLease } from "@/types/core/cache";
import type { DitherCanvasProps, DitherEffectOptions, DitherStatus } from "@/types/graphics/dither";

function renderWithBitmapLease(
  lease: WeightedLruLease<ImageBitmap>,
  render: (bitmap: ImageBitmap) => void,
): void {
  try {
    render(lease.value);
  } finally {
    lease.release();
  }
}

function renderDecodedBitmap(
  src: string,
  bitmap: ImageBitmap,
  generation: number,
  cancelled: boolean,
  render: (bitmap: ImageBitmap) => void,
): void {
  if (cancelled) {
    bitmap.close();

    return;
  }
  if (generation === ditherCacheGeneration()) {
    renderWithBitmapLease(ditherDecodeCache.setLeased(src, bitmap), render);

    return;
  }
  try {
    render(bitmap);
  } finally {
    bitmap.close();
  }
}

export function runDitherEffect({
  canvasRef,
  onErrorRef,
  onReadyRef,
  onProgressRef,
  jobRef,
  setStatus,
  src,
  effectOptions,
  effectScale,
  capToDisplay,
  displayScale,
  maxLongSide,
}: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  onErrorRef: RefObject<DitherCanvasProps["onError"]>;
  onReadyRef: RefObject<DitherCanvasProps["onReady"]>;
  onProgressRef: RefObject<DitherCanvasProps["onProgress"]>;
  jobRef: RefObject<number>;
  setStatus: Dispatch<SetStateAction<DitherStatus>>;
  src: string;
  effectOptions: DitherEffectOptions;
  effectScale: number;
  capToDisplay: boolean | undefined;
  displayScale: number;
  maxLongSide: number | undefined;
}): (() => void) | undefined {
  const canvas = canvasRef.current;

  if (!canvas) return;
  const cacheGeneration = ditherCacheGeneration();
  const state: { cancelled: boolean; unsubscribeJob: (() => void) | null } = {
    cancelled: false,
    unsubscribeJob: null,
  };
  let task: ScheduledTask | null = null;
  const { reportError, markReady } = createDitherReporter({
    onErrorRef,
    onReadyRef,
    setStatus,
  });

  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  if (!ctx) {
    reportError("DitherCanvas: 2D context is unavailable");

    return;
  }

  const { keyFor, fitScale, paintEntry, image } = resolveDitherPaint({
    src,
    effectOptions,
    effectScale,
    capToDisplay,
    canvas,
    displayScale,
    maxLongSide,
    ctx,
  });
  const processSource = (
    source: CanvasImageSource,
    sourceWidth: number,
    sourceHeight: number,
    renderScale: number,
    key: string,
  ) =>
    processDitherSource({
      state,
      reportError,
      markReady,
      paintEntry,
      jobRef,
      onProgressRef,
      src,
      effectOptions,
      key,
      cacheGeneration,
      source,
      sourceWidth,
      sourceHeight,
      renderScale,
    });

  const compute = (key: string | null) => {
    if (state.cancelled) return;
    const renderCached = (source: CanvasImageSource, sw: number, sh: number) => {
      if (state.cancelled) return;
      if (key === null) {
        const scale = fitScale(sw, sh);
        const fitKey = keyFor(scale);
        const hit = ditherRenderCache.get(fitKey);

        if (hit) {
          paintEntry(hit);
          markReady();

          return;
        }

        processSource(source, sw, sh, scale, fitKey);

        return;
      }

      processSource(source, sw, sh, effectScale, key);
    };

    const cachedLease = ditherDecodeCache.acquire(src);

    if (cachedLease) {
      renderWithBitmapLease(cachedLease, (bitmap) =>
        renderCached(bitmap, bitmap.width, bitmap.height),
      );

      return;
    }

    image.onload = () => {
      if (state.cancelled) return;

      if (typeof createImageBitmap === "function") {
        (async () => {
          const [bitmap, error] = await attempt(createImageBitmap(image));

          if (!error && bitmap) {
            renderDecodedBitmap(src, bitmap, cacheGeneration, state.cancelled, (stored) =>
              renderCached(stored, stored.width, stored.height),
            );

            return;
          }

          renderCached(image, image.naturalWidth, image.naturalHeight);
        })();
      } else {
        renderCached(image, image.naturalWidth, image.naturalHeight);
      }
    };

    image.onerror = () => {
      reportError(`Failed to load image: ${src}`);
    };

    image.src = src;
  };

  if (capToDisplay || maxLongSide !== undefined) {
    setStatus("loading");
    compute(null);
  } else {
    const key = keyFor(effectScale);
    const cached = ditherRenderCache.get(key);

    if (cached) {
      paintEntry(cached);
      markReady();
      task = scheduleTask("raf", 0, () => compute(key));
    } else {
      setStatus("loading");
      compute(key);
    }
  }

  return () => {
    state.cancelled = true;
    task?.cancel();
    image.onload = null;
    image.onerror = null;
    state.unsubscribeJob?.();
  };
}
