import type { MouseEvent as ReactMouseEvent } from "react";

import CropFrame from "@/components/shared/screenshot/crop.screenshot";
import type { StageSurfaceProps } from "@/types/ui/screenshot/stage";

const handlePreventDefault: (event: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void = (
  event,
) => event.preventDefault();

function StageSurface({
  surfaceRef,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
  handleDoubleClick,
  tool,
  view,
  blurSigma,
  maskUrl,
  bounds,
  inkRef,
  editor,
  inputRef,
  color,
  label,
  handleEditorKeyDown,
  handleCommitEditor,
  handleChange,
  crop,
  guides,
  hoverText,
  onCropChange,
}: StageSurfaceProps) {
  return (
    <div
      ref={surfaceRef}
      data-testid="screenshot-surface"
      className="absolute inset-0 touch-none select-none"
      onContextMenu={handlePreventDefault}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleDoubleClick}
    >
      <div
        data-testid="screenshot-picture"
        className={`absolute ${tool === "text" ? "cursor-text" : "cursor-crosshair"}`}
        style={{ height: view.height, left: view.left, top: view.top, width: view.width }}
      />
      {blurSigma > 0 && maskUrl && (
        <div
          data-testid="screenshot-blur"
          className="pointer-events-none absolute"
          style={{
            WebkitBackdropFilter: `blur(${blurSigma * view.scale}px)`,
            WebkitMaskImage: `url(${maskUrl})`,
            backdropFilter: `blur(${blurSigma * view.scale}px)`,
            height: view.height,
            left: view.left,
            maskImage: `url(${maskUrl})`,
            maskSize: "100% 100%",
            top: view.top,
            width: view.width,
          }}
        />
      )}
      <div
        data-testid="screenshot-space"
        className="pointer-events-none absolute z-(--z-panel)"
        style={{
          height: bounds.height,
          left: view.left,
          top: view.top,
          transform: `scale(${view.scale})`,
          transformOrigin: "0 0",
          width: bounds.width,
        }}
      >
        <canvas
          ref={inkRef}
          data-testid="screenshot-ink"
          width={bounds.width}
          height={bounds.height}
          className="absolute inset-0 h-full w-full"
        />
        {editor && (
          <input
            ref={inputRef}
            data-testid="screenshot-text-editor"
            data-text-editor="true"
            className="windows95-text pointer-events-auto absolute m-0 min-w-8 border border-dashed border-black bg-transparent p-0 outline-none"
            style={{
              color,
              fontSize: editor.size,
              left: editor.point.x,
              lineHeight: 1,
              top: editor.point.y,
            }}
            value={editor.value}
            aria-label={label}
            onKeyDown={handleEditorKeyDown}
            onBlur={handleCommitEditor}
            onChange={handleChange}
          />
        )}
      </div>
      {crop && (
        <CropFrame
          bounds={bounds}
          crop={crop}
          view={view}
          guides={guides}
          label={label}
          moveCursor={tool === "select" && hoverText ? "cursor-text" : "cursor-move"}
          onChange={onCropChange}
        />
      )}
    </div>
  );
}

export default StageSurface;
