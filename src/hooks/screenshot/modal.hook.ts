import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isString } from "@hullperse/hp_utils/is";
import { systemApi } from "@/api/system.api";
import type { StageHandle } from "@/types/core/stage.screenshot";
import {
  ANNOTATION_DEFAULT_BRUSH_SIZE,
  ANNOTATION_DEFAULT_COLOR,
  ANNOTATION_DEFAULT_TEXT_SIZE,
  SCREENSHOT_FORMAT_LABELS,
  SCREENSHOT_FORMATS,
  SCREENSHOT_HISTORY_DEFS,
} from "@/config/graphics/screenshot.config";
import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import type { ResolvedHotkeyDef } from "@/types/ui/hotkeys";
import { useI18n } from "@/hooks/i18n.hook";
import { Debouncer } from "@hullperse/hp_utils/debounce";
import { commit, createHistory, redo, undo } from "@/lib/core/graphics/annotation.utils";
import { fullCrop } from "@/lib/core/graphics/crop.utils";
import { canSaveScreenshot, defaultScreenshotName } from "@/lib/core/graphics/screenshot.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { attempt } from "@hullperse/hp_utils/attempt";
import { resolveFontFamily } from "@/lib/graphics/font.utils";
import { COPIED_FEEDBACK_MS, showError } from "@/lib/core/ui/notification.utils";
import { settingsAtoms } from "@/store/settings.store";
import { FIT } from "@/lib/screenshot/fit.utils";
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

export function useScreenshotEditor({ capture }: { capture: ScreenshotCapture }) {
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

    if (isString(picked)) setDir(picked);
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
