import type { CSSProperties } from "react";
import { cn } from "cn";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { DITHER_DEFAULTS } from "@/config/graphics/dither.config";
import { scheduleTask } from "@hullperse/hp_utils/shared";
import type { ScheduledTask } from "@/types/core/shared";
import { attempt, attemptSync } from "@hullperse/hp_utils/attempt";
import { renderDitherImage } from "@/lib/graphics/dither.render.utils";
import {
  ditherCacheKey,
  ditherDecodeCache,
  ditherRenderCache,
  getDitherWorker,
  postDitherJob,
  resetDitherWorker,
  subscribeWorkerJob,
  withDitherDefaults,
} from "@/lib/graphics/dither.utils";
import type {
  DitherCacheEntry,
  DitherCanvasProps,
  DitherStatus,
  DitherWorkerProgress,
  DitherWorkerRequest,
  DitherWorkerResponse,
} from "@/types/graphics/dither";

import ImageComponent from "@/components/ui/image.component";

let nextDitherJobId = 0;

const canvasStyle: CSSProperties | undefined = { imageRendering: "pixelated" };

function runDitherEffect({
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
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  onErrorRef: React.RefObject<DitherCanvasProps["onError"]>;
  onReadyRef: React.RefObject<DitherCanvasProps["onReady"]>;
  onProgressRef: React.RefObject<DitherCanvasProps["onProgress"]>;
  jobRef: React.RefObject<number>;
  setStatus: React.Dispatch<React.SetStateAction<DitherStatus>>;
  src: string;
  effectOptions: import("@/types/graphics/dither").DitherEffectOptions;
  effectScale: number;
  capToDisplay: boolean | undefined;
  displayScale: number;
  maxLongSide: number | undefined;
}): (() => void) | undefined {
  const canvas = canvasRef.current;

  if (!canvas) return;
  const state: { cancelled: boolean; unsubscribeJob: (() => void) | null } = {
    cancelled: false,
    unsubscribeJob: null,
  };
  let task: ScheduledTask | null = null;
  const reportError = (message: string) => {
    console.error(message);
    const notify = onErrorRef.current;

    if (notify) notify(message);
    setStatus("error");
  };

  const markReady = () => {
    setStatus("ready");
    onReadyRef.current?.();
  };

  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  if (!ctx) {
    reportError("DitherCanvas: 2D context is unavailable");

    return;
  }

  const { keyFor, fitScale, paintEntry, image } = logicPart1({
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
      source,
      sourceWidth,
      sourceHeight,
      renderScale,
    });

  const compute = (key: string | null) => {
    if (state.cancelled) return;
    const renderCached = (source: CanvasImageSource, sw: number, sh: number) => {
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

    const cachedBitmap = ditherDecodeCache.get(src);

    if (cachedBitmap) {
      renderCached(cachedBitmap, cachedBitmap.width, cachedBitmap.height);

      return;
    }

    image.onload = () => {
      if (state.cancelled) return;

      if (typeof createImageBitmap === "function") {
        (async () => {
          const [bitmap, error] = await attempt(createImageBitmap(image));

          if (!error && bitmap) {
            if (state.cancelled) {
              bitmap.close();

              return;
            }

            ditherDecodeCache.set(src, bitmap);
            renderCached(bitmap, bitmap.width, bitmap.height);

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

function processDitherSource({
  state,
  reportError,
  markReady,
  paintEntry,
  jobRef,
  onProgressRef,
  src,
  effectOptions,
  key,
  source,
  sourceWidth,
  sourceHeight,
  renderScale,
}: {
  state: { cancelled: boolean; unsubscribeJob: (() => void) | null };
  reportError: (message: string) => void;
  markReady: () => void;
  paintEntry: (entry: DitherCacheEntry) => void;
  jobRef: React.RefObject<number>;
  onProgressRef: React.RefObject<DitherCanvasProps["onProgress"]>;
  src: string;
  effectOptions: import("@/types/graphics/dither").DitherEffectOptions;
  key: string;
  source: CanvasImageSource;
  sourceWidth: number;
  sourceHeight: number;
  renderScale: number;
}): void {
  if (state.cancelled) return;
  const [, processError] = attemptSync(() => {
    const width = Math.max(1, Math.round(sourceWidth * renderScale));
    const height = Math.max(1, Math.round(sourceHeight * renderScale));
    const work = document.createElement("canvas");
    work.width = width;
    work.height = height;
    const workCtx = work.getContext("2d", { willReadFrequently: true });

    if (!workCtx) {
      reportError("DitherCanvas: 2D context is unavailable");

      return;
    }

    workCtx.imageSmoothingEnabled = true;
    workCtx.drawImage(source, 0, 0, width, height);
    const pixels = workCtx.getImageData(0, 0, width, height).data;
    const jobId = ++nextDitherJobId;
    jobRef.current = jobId;
    const worker = getDitherWorker();

    if (worker) {
      const onJobMessage = (event: MessageEvent<DitherWorkerResponse>) => {
        const { id, width: jobWidth, height: jobHeight, pixels } = event.data;

        if (state.cancelled || id !== jobRef.current) return;
        const fresh: DitherCacheEntry = {
          width: jobWidth,
          height: jobHeight,
          pixels: new Uint8ClampedArray(pixels),
        };
        ditherRenderCache.set(key, fresh);
        paintEntry(fresh);
        markReady();
      };

      const onJobError = () => {
        resetDitherWorker();

        if (!state.cancelled) reportError(`DitherCanvas: render worker failed for ${src}`);
      };

      const onJobProgress = (event: MessageEvent<DitherWorkerProgress>) => {
        const { id, done, total } = event.data;

        if (state.cancelled || id !== jobRef.current) return;
        onProgressRef.current?.(done, total);
      };

      state.unsubscribeJob = subscribeWorkerJob(worker, onJobMessage, onJobError, onJobProgress);
      const request: DitherWorkerRequest = {
        type: "render",
        id: jobId,
        width,
        height,
        pixels: pixels.buffer,
        options: effectOptions,
      };
      postDitherJob(worker, request, [pixels.buffer]);
    } else {
      const output = renderDitherImage(pixels, width, height, effectOptions, (doneRows) => {
        if (!state.cancelled) onProgressRef.current?.(doneRows, height);
      });
      const fresh: DitherCacheEntry = { width, height, pixels: output };
      ditherRenderCache.set(key, fresh);
      paintEntry(fresh);
      markReady();
    }
  });

  if (processError) {
    reportError(`DitherCanvas: failed to process image ${src} (${processError.message})`);
  }
}

function DitherCanvas({
  src,
  className,
  imageFit = "cover",
  ariaLabel,
  capToDisplay,
  displayScale = 1,
  maxLongSide,
  onError,
  onReady,
  onProgress,
  ref,
  scale,
  mode,
  matrix,
  strength,
  levels,
  palette,
  paletteMix,
  monochrome,
  contrast,
  grain,
  halftone,
  dotSize,
  dotSoftness,
  glyphs,
  glyphSize,
  scanlines,
  chromatic,
  barrel,
  vignette,
}: DitherCanvasProps) {
  const [status, setStatus] = useState<DitherStatus>("loading");
  const {
    canvasRef,
    onErrorRef,
    onReadyRef,
    onProgressRef,
    jobRef,
    setCanvasRefs,
    effectScale,
    effectOptions,
  } = useLogicPart1({
    onError,
    onReady,
    onProgress,
    ref,
    scale,
    mode,
    matrix,
    strength,
    levels,
    palette,
    paletteMix,
    monochrome,
    contrast,
    grain,
    halftone,
    dotSize,
    dotSoftness,
    glyphs,
    glyphSize,
    scanlines,
    chromatic,
    barrel,
    vignette,
  });

  useEffect(
    () =>
      runDitherEffect({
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
      }),
    [
      src,
      capToDisplay,
      displayScale,
      maxLongSide,
      effectScale,
      effectOptions,
      canvasRef,
      onProgressRef,
      setStatus,
      onReadyRef,
      onErrorRef,
      jobRef,
    ],
  );

  return (
    <div className={cn("relative", className)}>
      <renderParts.part1 src={src} imageFit={imageFit} />
      <renderParts.part2
        setCanvasRefs={setCanvasRefs}
        imageFit={imageFit}
        ariaLabel={ariaLabel}
        status={status}
      />
    </div>
  );
}

export default DitherCanvas;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({ src, imageFit }: { src: string; imageFit: "contain" | "cover" }) {
  return (
    <ImageComponent
      src={src}
      alt=""
      aria-hidden="true"
      type={imageFit}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

function renderPart2({
  setCanvasRefs,
  imageFit,
  ariaLabel,
  status,
}: {
  setCanvasRefs: (node: HTMLCanvasElement | null) => void;
  imageFit: "contain" | "cover";
  ariaLabel: string | undefined;
  status: import("@/types/graphics/dither").DitherStatus;
}) {
  return (
    <canvas
      ref={setCanvasRefs}
      className={cn(
        "absolute inset-0 h-full w-full",
        imageFit === "cover" ? "object-cover" : "object-contain",
      )}
      style={canvasStyle}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      aria-busy={status === "loading"}
    />
  );
}

function useLogicPart1({
  onError,
  onReady,
  onProgress,
  ref,
  scale,
  mode,
  matrix,
  strength,
  levels,
  palette,
  paletteMix,
  monochrome,
  contrast,
  grain,
  halftone,
  dotSize,
  dotSoftness,
  glyphs,
  glyphSize,
  scanlines,
  chromatic,
  barrel,
  vignette,
}: {
  onError: ((message: string) => void) | undefined;
  onReady: (() => void) | undefined;
  onProgress: ((doneRows: number, totalRows: number) => void) | undefined;
  ref: React.Ref<HTMLCanvasElement> | undefined;
  scale: number | undefined;
  mode: import("@/types/graphics/dither").DitherMode | undefined;
  matrix: import("@/types/graphics/dither").DitherMatrix | undefined;
  strength: number | undefined;
  levels: number | undefined;
  palette: import("@/types/graphics/dither").DitherRGB[] | undefined;
  paletteMix: number | undefined;
  monochrome: boolean | undefined;
  contrast: number | undefined;
  grain: number | undefined;
  halftone: number | undefined;
  dotSize: number | undefined;
  dotSoftness: number | undefined;
  glyphs: number | undefined;
  glyphSize: number | undefined;
  scanlines: number | undefined;
  chromatic: number | undefined;
  barrel: number | undefined;
  vignette: number | undefined;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onErrorRef = useRef<DitherCanvasProps["onError"]>(onError);
  const onReadyRef = useRef<DitherCanvasProps["onReady"]>(onReady);
  const onProgressRef = useRef<DitherCanvasProps["onProgress"]>(onProgress);
  const jobRef = useRef<number>(0);
  const setCanvasRefs = useCallback<(node: HTMLCanvasElement | null) => void>(
    (node: HTMLCanvasElement | null) => {
      canvasRef.current = node;

      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  const effectScale = scale ?? DITHER_DEFAULTS.scale;
  const effectOptions = useMemo<import("@/types/graphics/dither").DitherEffectOptions>(
    () =>
      withDitherDefaults({
        mode,
        matrix,
        strength,
        levels,
        palette,
        paletteMix,
        monochrome,
        contrast,
        grain,
        halftone,
        dotSize,
        dotSoftness,
        glyphs,
        glyphSize,
        scanlines,
        chromatic,
        barrel,
        vignette,
      }),
    [
      mode,
      matrix,
      strength,
      levels,
      palette,
      paletteMix,
      monochrome,
      contrast,
      grain,
      halftone,
      dotSize,
      dotSoftness,
      glyphs,
      glyphSize,
      scanlines,
      chromatic,
      barrel,
      vignette,
    ],
  );

  useEffect(() => {
    onErrorRef.current = onError;
    onReadyRef.current = onReady;
    onProgressRef.current = onProgress;
  });

  return {
    canvasRef,
    onErrorRef,
    onReadyRef,
    onProgressRef,
    jobRef,
    setCanvasRefs,
    effectScale,
    effectOptions,
  };
}

function logicPart1({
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
  effectOptions: import("@/types/graphics/dither").DitherEffectOptions;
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
