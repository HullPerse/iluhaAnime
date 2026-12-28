import type { ShotToolbarProps } from "@/types/core/tools.screenshot";
import { Droplets, Eraser, MousePointer2, Pencil, Redo2, Trash2, Type, Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import { ColorPickerTrigger } from "@/components/ui/color/trigger.color";
import { createMatch } from "@hullperse/hp_utils/match";
import { paintsWithColor } from "@/lib/graphics/screenshot.tools.utils";
import { ANNOTATION_BRUSH_SIZES, ANNOTATION_TEXT_SIZES } from "@/config/graphics/screenshot.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useKeybindTitle } from "@/hooks/keybind.title.hook";
import type { ScreenshotTool } from "@/types/core/screenshot";

const SCREENSHOT_TOOLS: readonly ScreenshotTool[] = ["select", "pencil", "eraser", "text", "blur"];

const getToolIcon = createMatch<ScreenshotTool>().exhaustive({
  select: MousePointer2,
  pencil: Pencil,
  eraser: Eraser,
  text: Type,
  blur: Droplets,
});

const getToolKey = createMatch<ScreenshotTool>().exhaustive({
  select: "screenshot.tool.select",
  pencil: "screenshot.tool.pencil",
  eraser: "screenshot.tool.eraser",
  text: "screenshot.tool.text",
  blur: "screenshot.tool.blur",
});

const GROUP = "windows95-active-border bg-field flex flex-row p-0.5";
const OPTION =
  "windows95-text focus-visible:outline-text flex size-6 shrink-0 cursor-pointer items-center justify-center focus-visible:outline-1 focus-visible:outline-offset-[-3px] focus-visible:outline-dotted";
const OPTION_ON = "bg-secondary text-title-text";
const OPTION_OFF = "text-text hover:bg-muted";

function ScreenshotToolbar({
  tool,
  color,
  brushSize,
  textSize,
  canUndo,
  canRedo,
  canClear,
  onToolChange,
  onColorChange,
  onBrushSizeChange,
  onTextSizeChange,
  onUndo,
  onRedo,
  onClear,
}: ShotToolbarProps) {
  const { t } = useI18n();
  const undoTitle = useKeybindTitle(t("screenshot.undo"), "screenshot.history.undo");
  const redoTitle = useKeybindTitle(t("screenshot.redo"), "screenshot.history.redo");
  const sizes = tool === "text" ? ANNOTATION_TEXT_SIZES : ANNOTATION_BRUSH_SIZES;
  const activeSize = tool === "text" ? textSize : brushSize;

  return (
    <div className="flex w-full flex-row flex-wrap items-center gap-1">
      <div role="group" aria-label={t("screenshot.tools")} className={GROUP}>
        {SCREENSHOT_TOOLS.map((value) => {
          const Icon = getToolIcon(value);

          return (
            <Button
              variant="bare"
              size="none"
              hint={t(getToolKey(value))}
              key={value}
              aria-pressed={tool === value}
              className={`${OPTION} ${tool === value ? OPTION_ON : OPTION_OFF}`}
              onClick={() => onToolChange(value)}
            >
              <Icon className="size-3.5" />
            </Button>
          );
        })}
      </div>
      {paintsWithColor(tool) && (
        <ColorPickerTrigger
          value={color}
          onChange={onColorChange}
          label={t("screenshot.color.custom")}
        />
      )}
      {tool !== "select" && (
        <div
          role="group"
          aria-label={t(tool === "text" ? "screenshot.text.size" : "screenshot.brush")}
          className={GROUP}
        >
          {sizes.map((value) => (
            <Button
              variant="bare"
              size="none"
              hint={t("screenshot.size.option", { size: value })}
              key={value}
              aria-pressed={activeSize === value}
              className={`${OPTION} ${activeSize === value ? OPTION_ON : OPTION_OFF}`}
              onClick={() => (tool === "text" ? onTextSizeChange(value) : onBrushSizeChange(value))}
            >
              {tool === "text" ? (
                <span style={{ fontSize: 8 + value / 5, lineHeight: 1 }}>A</span>
              ) : (
                <span
                  className="bg-text block rounded-full"
                  style={{ height: 2 + value / 1.5, width: 2 + value / 1.5 }}
                />
              )}
            </Button>
          ))}
        </div>
      )}
      <div className="ml-auto flex flex-row items-center gap-1">
        <Button
          size="icon"
          aria-label={t("screenshot.undo")}
          title={undoTitle}
          disabled={!canUndo}
          onClick={onUndo}
        >
          <Undo2 />
        </Button>
        <Button
          size="icon"
          aria-label={t("screenshot.redo")}
          title={redoTitle}
          disabled={!canRedo}
          onClick={onRedo}
        >
          <Redo2 />
        </Button>
        <Button size="icon" hint={t("screenshot.clear")} disabled={!canClear} onClick={onClear}>
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}

export default ScreenshotToolbar;
