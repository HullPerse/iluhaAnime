import { createMatch } from "@hullperse/hp_utils/match";
import ScreenshotStage from "@/components/shared/screenshot/stage.screenshot";
import type { StageHandle } from "@/types/core/stage.screenshot";
import ScreenshotToolbar from "@/components/shared/screenshot/tools.screenshot";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { canRedo, canUndo } from "@/lib/core/graphics/annotation.utils";
import { isSquare } from "@/lib/core/graphics/crop.utils";
import { assetUrl } from "@/lib/graphics/image.utils";
import type {
  AnnotationHistory,
  AnnotationItem,
  CropBounds,
  CropRect,
  ScreenshotCapture,
  ScreenshotScale,
  ScreenshotTool,
} from "@/types/core/screenshot";

const getToolHint = createMatch<ScreenshotTool>().exhaustive({
  select: "screenshot.hint.select",
  pencil: "screenshot.hint.pencil",
  eraser: "screenshot.hint.eraser",
  text: "screenshot.hint.text",
  blur: "screenshot.hint.blur",
});

function ModalControls({
  capture,
  t,
  active,
  family,
  bounds,
  crop,
  scale,
  tool,
  color,
  textSize,
  brushSize,
  items,
  stageRef,
  setCrop,
  setScale,
  handleCommitItems,
  history,
  canClearAnnotations,
  setTool,
  setColor,
  setBrushSize,
  setTextSize,
  handleSetHistory,
  handleRedo,
  handleClear,
  selection,
  handleSetScale,
  fitted,
  handleSetCrop,
  dir,
  handleBrowse,
}: {
  capture: ScreenshotCapture;
  t: ReturnType<typeof useI18n>["t"];
  active: CropRect;
  family: string;
  bounds: CropBounds;
  crop: CropRect | null;
  scale: ScreenshotScale;
  tool: ScreenshotTool;
  color: string;
  textSize: number;
  brushSize: number;
  items: AnnotationItem[];
  stageRef: React.RefObject<StageHandle | null>;
  setCrop: React.Dispatch<React.SetStateAction<CropRect | null>>;
  setScale: React.Dispatch<React.SetStateAction<ScreenshotScale>>;
  handleCommitItems: (next: AnnotationItem[]) => void;
  history: AnnotationHistory;
  canClearAnnotations: boolean;
  setTool: React.Dispatch<React.SetStateAction<ScreenshotTool>>;
  setColor: React.Dispatch<React.SetStateAction<string>>;
  setBrushSize: React.Dispatch<React.SetStateAction<number>>;
  setTextSize: React.Dispatch<React.SetStateAction<number>>;
  handleSetHistory: () => void;
  handleRedo: () => void;
  handleClear: () => void;
  selection: CropRect | null;
  handleSetScale: () => void;
  fitted: boolean;
  handleSetCrop: () => void;
  dir: string;
  handleBrowse: () => Promise<void>;
}) {
  return (
    <>
      <ScreenshotStage
        src={assetUrl(capture.path)}
        alt={t("screenshot.title")}
        label={t("screenshot.crop.aria", {
          width: active.width,
          height: active.height,
          x: active.x,
          y: active.y,
        })}
        family={family}
        bounds={bounds}
        crop={crop}
        scale={scale}
        tool={tool}
        color={color}
        size={tool === "text" ? textSize : brushSize}
        items={items}
        handleRef={stageRef}
        onCropChange={setCrop}
        onScaleChange={setScale}
        onCommit={handleCommitItems}
      />
      <ScreenshotToolbar
        tool={tool}
        color={color}
        brushSize={brushSize}
        textSize={textSize}
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        canClear={canClearAnnotations}
        onToolChange={setTool}
        onColorChange={setColor}
        onBrushSizeChange={setBrushSize}
        onTextSizeChange={setTextSize}
        onUndo={handleSetHistory}
        onRedo={handleRedo}
        onClear={handleClear}
      />
      <div className="flex w-full flex-row flex-wrap items-center gap-2">
        <span className="windows95-text text-xs tabular-nums">
          {t("screenshot.size", { width: active.width, height: active.height })}
        </span>
        <span
          className={
            selection !== null && isSquare(active)
              ? "windows95-active-border bg-primary windows95-text px-1 text-xs"
              : "hidden"
          }
        >
          {t("screenshot.crop.square")}
        </span>
        <span className="windows95-text text-hint text-xs">
          {tool === "select" && selection === null
            ? t("screenshot.crop.empty")
            : t(getToolHint(tool))}
        </span>
        <Button
          className="ml-auto"
          onClick={handleSetScale}
          disabled={fitted}
          title={t("screenshot.crop.zoom")}
        >
          {Math.round(scale.zoom * 100)}%
        </Button>
        <Button onClick={handleSetCrop} disabled={selection === null}>
          {t("screenshot.crop.reset")}
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <span className="windows95-text text-xs">{t("screenshot.folder")}</span>
        <div className="flex flex-row gap-1">
          <Input value={dir} readOnly title={dir} aria-label={t("screenshot.folder")} />
          <Button onClick={handleBrowse} className="shrink-0">
            {t("picker.browse")}
          </Button>
        </div>
      </div>
    </>
  );
}

export default ModalControls;
