import DitherCanvas from "@/components/shared/dither.component";
import { DITHER_BAKE_MAX_SIDE } from "@/config/graphics/dither.config";
import type { DitherEffectOptions } from "@/types/graphics/dither";

function PreviewStage({
  src,
  renderScale,
  renderOptions,
  handleSetCanSave,
  handleShowError,
  baking,
  bakeRef,
  handleBakeFullFrame,
  handleSetBakeProgress,
  handleError,
}: {
  src: string;
  renderScale: number;
  renderOptions: DitherEffectOptions;
  handleSetCanSave: () => void;
  handleShowError: (message: string) => void;
  baking: boolean;
  bakeRef: React.RefObject<HTMLCanvasElement | null>;
  handleBakeFullFrame: () => Promise<void>;
  handleSetBakeProgress: (done: number, total: number) => void;
  handleError: (message: string) => void;
}) {
  return (
    <>
      <DitherCanvas
        src={src}
        className="bg-primary h-56 w-full shrink-0"
        capToDisplay
        scale={renderScale}
        {...renderOptions}
        onReady={handleSetCanSave}
        onError={handleShowError}
      />
      {baking && (
        <DitherCanvas
          ref={bakeRef}
          src={src}
          className="hidden"
          maxLongSide={DITHER_BAKE_MAX_SIDE}
          scale={renderScale}
          {...renderOptions}
          onReady={handleBakeFullFrame}
          onProgress={handleSetBakeProgress}
          onError={handleError}
        />
      )}
    </>
  );
}

export default PreviewStage;
