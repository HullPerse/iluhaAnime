import type { ChangeEvent } from "react";
import { useCallback } from "react";
import Modal from "@/components/shared/modal.component";
import { useScreenshotSave } from "@/hooks/screenshot/save.hook";
import { commit, redo, undo } from "@/lib/core/graphics/annotation.utils";
import { FIT } from "@/lib/screenshot/fit.utils";
import type { ScreenshotCapture, ScreenshotFormat } from "@/types/core/screenshot";
import { useScreenshotEditor } from "@/hooks/screenshot/modal.hook";
import ModalControls from "@/components/shared/screenshot/modal/controls.modal";
import ModalFields from "@/components/shared/screenshot/modal/fields.modal";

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
  } = useScreenshotEditor({ capture });

  const { save } = useScreenshotSave({
    canSave,
    setSaving,
    capture,
    dir,
    name,
    format,
    selection,
    stageRef,
    t,
    openFolder,
    onClose,
  });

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
      <ModalControls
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
      <ModalFields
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
