import type { CSSProperties } from "react";
import { cn } from "cn";
import { useEffect, useState } from "react";

import { useDitherCanvas } from "@/hooks/dither/canvas.hook";
import { runDitherEffect } from "@/lib/graphics/dither/effect.utils";
import type { DitherCanvasProps, DitherStatus } from "@/types/graphics/dither";

import ImageComponent from "@/components/ui/image.component";

const canvasStyle: CSSProperties | undefined = { imageRendering: "pixelated" };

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
  } = useDitherCanvas({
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
      <ImageComponent
        src={src}
        alt=""
        aria-hidden="true"
        type={imageFit}
        className="absolute inset-0 h-full w-full object-cover"
      />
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
    </div>
  );
}

export default DitherCanvas;
