import type { RefObject } from "react";

import { attemptSync } from "@hullperse/hp_utils/attempt";
import { renderDitherImage } from "@/lib/graphics/dither.render.utils";
import {
  cacheDitherRender,
  getDitherWorker,
  postDitherJob,
  resetDitherWorker,
  subscribeWorkerJob,
} from "@/lib/graphics/dither.utils";
import type {
  DitherCacheEntry,
  DitherCanvasProps,
  DitherEffectOptions,
  DitherWorkerProgress,
  DitherWorkerRequest,
  DitherWorkerResponse,
} from "@/types/graphics/dither";

let nextDitherJobId = 0;

export function processDitherSource({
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
}: {
  state: { cancelled: boolean; unsubscribeJob: (() => void) | null };
  reportError: (message: string) => void;
  markReady: () => void;
  paintEntry: (entry: DitherCacheEntry) => void;
  jobRef: RefObject<number>;
  onProgressRef: RefObject<DitherCanvasProps["onProgress"]>;
  src: string;
  effectOptions: DitherEffectOptions;
  key: string;
  cacheGeneration: number;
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
        cacheDitherRender(key, fresh, cacheGeneration);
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
      cacheDitherRender(key, fresh, cacheGeneration);
      paintEntry(fresh);
      markReady();
    }
  });

  if (processError) {
    reportError(`DitherCanvas: failed to process image ${src} (${processError.message})`);
  }
}
