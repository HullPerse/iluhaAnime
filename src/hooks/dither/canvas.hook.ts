import { useCallback, useEffect, useMemo, useRef } from "react";

import { DITHER_DEFAULTS } from "@/config/graphics/dither.config";
import { withDitherDefaults } from "@/lib/graphics/dither.utils";
import type {
  DitherCanvasOptions,
  DitherCanvasProps,
  DitherEffectOptions,
} from "@/types/graphics/dither";

export function useDitherCanvas({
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
}: DitherCanvasOptions) {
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
  const effectOptions = useMemo<DitherEffectOptions>(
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
