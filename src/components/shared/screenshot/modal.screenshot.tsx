import type { ChangeEvent } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import { Check, ClipboardCopy } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createMatch } from "@hullperse/hp_utils/match";
import { systemApi } from "@/api/system.api";
import Modal from "@/components/shared/modal.component";
import ScreenshotStage from "@/components/shared/screenshot/stage.screenshot";
import type { StageHandle } from "@/types/core/stage.screenshot";
import ScreenshotToolbar from "@/components/shared/screenshot/tools.screenshot";
import { Button } from "@/components/ui/button.component";
import { Checkbox } from "@/components/ui/checkbox.component";
import { Input } from "@/components/ui/input.component";
import Select from "@/components/ui/select.component";
import {
  ANNOTATION_DEFAULT_BRUSH_SIZE,
  ANNOTATION_DEFAULT_COLOR,
  ANNOTATION_DEFAULT_TEXT_SIZE,
  CROP_ZOOM_FIT,
  SCREENSHOT_FORMAT_LABELS,
  SCREENSHOT_FORMATS,
  SCREENSHOT_HISTORY_DEFS,
} from "@/config/graphics/screenshot.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";
import { useI18n } from "@/hooks/i18n.hook";
import { Debouncer } from "@hullperse/hp_utils/debounce";
import {
  canRedo,
  canUndo,
  commit,
  createHistory,
  redo,
  undo,
} from "@/lib/core/graphics/annotation.utils";
import { fullCrop, isSquare, NO_PAN } from "@/lib/core/graphics/crop.utils";
import { canSaveScreenshot, defaultScreenshotName } from "@/lib/core/graphics/screenshot.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt, reportBackgroundError } from "@hullperse/hp_utils/attempt";
import { resolveFontFamily } from "@/lib/graphics/font.utils";
import { assetUrl } from "@/lib/graphics/image.utils";
import { COPIED_FEEDBACK_MS, showError } from "@/lib/core/ui/notification.utils";
import { patchSettings, settingsAtoms } from "@/store/settings.store";
import type {
  AnnotationHistory,
  AnnotationItem,
  CropBounds,
  CropRect,
  ScreenshotCapture,
  ScreenshotFormat,
  ScreenshotScale,
  ScreenshotTool,
} from "@/types/core/screenshot";

const FIT: ScreenshotScale = { zoom: CROP_ZOOM_FIT, pan: NO_PAN };

const getToolHint = createMatch<ScreenshotTool>().exhaustive({
  select: "screenshot.hint.select",
  pencil: "screenshot.hint.pencil",
  eraser: "screenshot.hint.eraser",
  text: "screenshot.hint.text",
  blur: "screenshot.hint.blur",
});

function ScreenshotModal({
  capture,
  onClose,
}: {
  capture: ScreenshotCapture;
  onClose: () => void;
}) {
  const {
    t,
    dir,
    name,
    setName,
    format,
    setFormat,
    openFolder,
    setOpenFolder,
    saving,
    setSaving,
    copied,
    copying,
    crop,
    setCrop,
    scale,
    setScale,
    tool,
    setTool,
    color,
    setColor,
    brushSize,
    setBrushSize,
    textSize,
    setTextSize,
    history,
    setHistory,
    stageRef,
    family,
    bounds,
    selection,
    active,
    fitted,
    canSave,
    items,
    canClearAnnotations,
    formatOptions,
    handleCommitItems,
    browse,
    copy,
  } = useLogicPart1({ capture });

  const save = useCallback<() => Promise<void>>(async () => {
    if (!canSave) return;
    setSaving(true);

    try {
      const [, error] = await attempt(
        systemApi.saveScreenshot({
          sourcePath: capture.path,
          dir,
          name: name.trim(),
          format,
          crop: selection,
          layers: stageRef.current?.layers() ?? undefined,
        }),
      );

      if (error) {
        showError(t("common.error"), t("screenshot.save.error"));

        return;
      }
    } finally {
      setSaving(false);
    }

    patchSettings({
      screenshotDir: dir,
      screenshotFormat: format,
      screenshotOpenFolder: openFolder,
    });
    onClose();

    if (!openFolder) return;
    const [, openError] = await attempt(openPath(dir));

    if (openError) reportBackgroundError("screenshot.open-folder", openError);
  }, [canSave, setSaving, capture, dir, name, format, selection, stageRef, t, openFolder, onClose]);

  const handlecanClose = useCallback<() => boolean>(() => !saving && !copying, [saving, copying]);
  const handleSetHistory = useCallback<() => void>(() => setHistory(undo), [setHistory]);
  const handleRedo = useCallback<() => void>(() => setHistory(redo), [setHistory]);
  const handleClear = useCallback<() => void>(
    () => setHistory((previous) => commit(previous, [])),
    [setHistory],
  );
  const handleSetScale = useCallback<() => void>(() => setScale(FIT), [setScale]);
  const handleSetCrop = useCallback<() => void>(() => setCrop(null), [setCrop]);
  const handleBrowse = useCallback<() => Promise<void>>(() => browse(), [browse]);
  const handleSetName = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >((event) => setName(event.target.value), [setName]);
  const handleSetFormat = useCallback<(value: ScreenshotFormat) => void>(
    (value) => setFormat(value === "jpeg" ? "jpeg" : "png"),
    [setFormat],
  );
  const handleCopy = useCallback<() => Promise<void>>(() => copy(), [copy]);
  const handleSave = useCallback<() => Promise<void>>(() => save(), [save]);

  return (
    <Modal
      header={t("screenshot.title")}
      onClose={onClose}
      canClose={handlecanClose}
      className="w-4xl"
      contentClassName="gap-2"
    >
      <renderParts.part1
        capture={capture}
        t={t}
        active={active}
        family={family}
        bounds={bounds}
        crop={crop}
        scale={scale}
        tool={tool}
        color={color}
        textSize={textSize}
        brushSize={brushSize}
        items={items}
        stageRef={stageRef}
        setCrop={setCrop}
        setScale={setScale}
        handleCommitItems={handleCommitItems}
        history={history}
        canClearAnnotations={canClearAnnotations}
        setTool={setTool}
        setColor={setColor}
        setBrushSize={setBrushSize}
        setTextSize={setTextSize}
        handleSetHistory={handleSetHistory}
        handleRedo={handleRedo}
        handleClear={handleClear}
        selection={selection}
        handleSetScale={handleSetScale}
        fitted={fitted}
        handleSetCrop={handleSetCrop}
        dir={dir}
        handleBrowse={handleBrowse}
      />
      <renderParts.part2
        t={t}
        name={name}
        handleSetName={handleSetName}
        format={format}
        handleSetFormat={handleSetFormat}
        formatOptions={formatOptions}
        openFolder={openFolder}
        setOpenFolder={setOpenFolder}
        handleCopy={handleCopy}
        copied={copied}
        copying={copying}
        handleSave={handleSave}
        canSave={canSave}
        saving={saving}
      />
    </Modal>
  );
}

export default ScreenshotModal;

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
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
  capture: import("@/types/core/screenshot").ScreenshotCapture;
  t: ReturnType<typeof useI18n>["t"];
  active: import("@/types/core/screenshot").CropRect;
  family: string;
  bounds: import("@/types/core/screenshot").CropBounds;
  crop: import("@/types/core/screenshot").CropRect | null;
  scale: import("@/types/core/screenshot").ScreenshotScale;
  tool: import("@/types/core/screenshot").ScreenshotTool;
  color: string;
  textSize: number;
  brushSize: number;
  items: import("@/types/core/screenshot").AnnotationItem[];
  stageRef: React.RefObject<import("@/types/core/stage.screenshot").StageHandle | null>;
  setCrop: React.Dispatch<React.SetStateAction<import("@/types/core/screenshot").CropRect | null>>;
  setScale: React.Dispatch<React.SetStateAction<import("@/types/core/screenshot").ScreenshotScale>>;
  handleCommitItems: (next: import("@/types/core/screenshot").AnnotationItem[]) => void;
  history: import("@/types/core/screenshot").AnnotationHistory;
  canClearAnnotations: boolean;
  setTool: React.Dispatch<React.SetStateAction<import("@/types/core/screenshot").ScreenshotTool>>;
  setColor: React.Dispatch<React.SetStateAction<string>>;
  setBrushSize: React.Dispatch<React.SetStateAction<number>>;
  setTextSize: React.Dispatch<React.SetStateAction<number>>;
  handleSetHistory: () => void;
  handleRedo: () => void;
  handleClear: () => void;
  selection: import("@/types/core/screenshot").CropRect | null;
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
        <Button
          onClick={handleSetCrop}
          disabled={selection === null}
          title={t("screenshot.crop.reset")}
        >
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

function renderPart2({
  t,
  name,
  handleSetName,
  format,
  handleSetFormat,
  formatOptions,
  openFolder,
  setOpenFolder,
  handleCopy,
  copied,
  copying,
  handleSave,
  canSave,
  saving,
}: {
  t: ReturnType<typeof useI18n>["t"];
  name: string;
  handleSetName: (event: React.ChangeEvent<HTMLInputElement, HTMLInputElement>) => void;
  format: import("@/types/core/screenshot").ScreenshotFormat;
  handleSetFormat: (value: import("@/types/core/screenshot").ScreenshotFormat) => void;
  formatOptions: { value: import("@/types/core/screenshot").ScreenshotFormat; label: string }[];
  openFolder: boolean;
  setOpenFolder: React.Dispatch<React.SetStateAction<boolean>>;
  handleCopy: () => Promise<void>;
  copied: boolean;
  copying: boolean;
  handleSave: () => Promise<void>;
  canSave: boolean;
  saving: boolean;
}) {
  return (
    <>
      <div className="flex flex-row gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="windows95-text text-xs">{t("screenshot.name")}</span>
          <Input value={name} onChange={handleSetName} aria-label={t("screenshot.name")} />
        </div>
        <div className="flex w-40 shrink-0 flex-col gap-1">
          <span className="windows95-text text-xs">{t("screenshot.format")}</span>
          <Select
            value={format}
            onChange={handleSetFormat}
            options={formatOptions}
            label={t("screenshot.format")}
          />
        </div>
      </div>
      <div className="flex flex-row items-center gap-1">
        <Checkbox
          checked={openFolder}
          onChange={setOpenFolder}
          aria-label={t("screenshot.open.folder")}
        />
        <span className="windows95-text text-xs">{t("screenshot.open.folder")}</span>
      </div>
      <section className="mt-auto flex w-full flex-row items-center justify-between gap-2">
        <Button
          variant="outline"
          onClick={handleCopy}
          disabled={copied || copying}
          title={t("screenshot.copy")}
        >
          {copied ? <Check /> : <ClipboardCopy />}
          {copied ? t("screenshot.copy.done") : t("screenshot.copy")}
        </Button>
        <Button variant="success" onClick={handleSave} disabled={!canSave} loading={saving}>
          {t("screenshot.save")}
        </Button>
      </section>
    </>
  );
}

function useLogicPart1({
  capture,
}: {
  capture: import("@/types/core/screenshot").ScreenshotCapture;
}) {
  const { t } = useI18n();
  const savedDir = useCell(settingsAtoms.screenshotDir);
  const savedFormat = useCell(settingsAtoms.screenshotFormat);
  const savedOpenFolder = useCell(settingsAtoms.screenshotOpenFolder);
  const [dir, setDir] = useState<string>(savedDir ?? capture.defaultDir);
  const [name, setName] = useState<string>(() => defaultScreenshotName());
  const [format, setFormat] = useState<ScreenshotFormat>(savedFormat);
  const [openFolder, setOpenFolder] = useState<boolean>(savedOpenFolder);
  const [saving, setSaving] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [copying, setCopying] = useState<boolean>(false);
  const [crop, setCrop] = useState<CropRect | null>(null);
  const [scale, setScale] = useState<ScreenshotScale>(FIT);
  const [tool, setTool] = useState<ScreenshotTool>("select");
  const [color, setColor] = useState<string>(ANNOTATION_DEFAULT_COLOR);
  const [brushSize, setBrushSize] = useState<number>(ANNOTATION_DEFAULT_BRUSH_SIZE);
  const [textSize, setTextSize] = useState<number>(ANNOTATION_DEFAULT_TEXT_SIZE);
  const [history, setHistory] = useState<AnnotationHistory>(createHistory);
  const stageRef = useRef<StageHandle>(null);
  const copyHideRef = useRef<Debouncer<[]> | null>(null);
  const hideCopiedSoon = useCallback<() => void>(() => {
    if (copyHideRef.current === null) {
      copyHideRef.current = new Debouncer(() => setCopied(false), {
        wait: COPIED_FEEDBACK_MS,
      });
    }

    copyHideRef.current.maybeExecute();
  }, [copyHideRef, setCopied]);

  const family = useMemo<string>(() => resolveFontFamily(), []);
  const bounds = useMemo<CropBounds>(
    () => ({ width: capture.width, height: capture.height }),
    [capture.width, capture.height],
  );
  const selection = crop;
  const active = crop ?? fullCrop(bounds);
  const fitted = scale.zoom === FIT.zoom && scale.pan.x === 0 && scale.pan.y === 0;
  const canSave = canSaveScreenshot(name, dir) && !saving;
  const items = history.present;
  const canClearAnnotations = items.length > 0;
  const formatOptions = useMemo<{ value: ScreenshotFormat; label: string }[]>(
    () =>
      SCREENSHOT_FORMATS.map((value) => ({
        value,
        label: t(SCREENSHOT_FORMAT_LABELS[value]),
      })),
    [t],
  );

  useEffect(() => () => copyHideRef.current?.cancel(), []);

  const historyDefs: ResolvedHotkeyDef<"undo" | "redo">[] = SCREENSHOT_HISTORY_DEFS.map((def) => ({
    ...def,
    keybindId: `screenshot.history.${def.id}`,
  }));
  useResolvedHotkeys(historyDefs, {
    ignore: (event) =>
      event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement,
    onAction: (id) => setHistory(id === "undo" ? undo : redo),
  });

  const handleCommitItems = useCallback<(next: AnnotationItem[]) => void>(
    (next: AnnotationItem[]) => {
      setHistory((previous) => commit(previous, next));
    },
    [],
  );

  const browse = useCallback<() => Promise<void>>(async () => {
    const picked = await open({
      directory: true,
      multiple: false,
      defaultPath: dir || undefined,
      title: t("picker.select.folder"),
    });

    if (typeof picked === "string") setDir(picked);
  }, [dir, t, setDir]);

  const copy = useCallback<() => Promise<void>>(async () => {
    if (copying) return;
    setCopying(true);
    const [, copyError] = await attempt(
      (async () => {
        const [, writeError] = await attempt(
          systemApi.copyScreenshot(
            capture.path,
            selection,
            stageRef.current?.layers() ?? undefined,
          ),
        );

        if (writeError) {
          setCopied(false);
          showError(t("common.error"), t("screenshot.copy.error"));
        } else {
          setCopied(true);
          hideCopiedSoon();
        }
      })(),
    );
    setCopying(false);

    if (copyError !== null) throw copyError;
  }, [copying, setCopying, capture, selection, stageRef, setCopied, t, hideCopiedSoon]);

  return {
    t,
    dir,
    name,
    setName,
    format,
    setFormat,
    openFolder,
    setOpenFolder,
    saving,
    setSaving,
    copied,
    copying,
    crop,
    setCrop,
    scale,
    setScale,
    tool,
    setTool,
    color,
    setColor,
    brushSize,
    setBrushSize,
    textSize,
    setTextSize,
    history,
    setHistory,
    stageRef,
    family,
    bounds,
    selection,
    active,
    fitted,
    canSave,
    items,
    canClearAnnotations,
    formatOptions,
    handleCommitItems,
    browse,
    copy,
  };
}
