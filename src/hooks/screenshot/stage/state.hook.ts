import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { scheduleTask } from "@hullperse/hp_utils/shared";

import { blurSigmaFor, isBlurItem } from "@/lib/core/graphics/annotation.utils";
import { fitView } from "@/lib/core/graphics/crop.utils";
import type {
  AnnotationItem,
  CropBounds,
  CropGuide,
  CropPoint,
  CropView,
} from "@/types/core/screenshot";
import type { DragState, PanState, TextEditor } from "@/types/core/stage.screenshot";
import type { StageStateOptions } from "@/types/ui/screenshot/stage";

export function useStageState({ bounds, scale, items, size }: StageStateOptions) {
  const [box, setBox] = useState<CropBounds>({ width: 0, height: 0 });
  const [guides, setGuides] = useState<CropGuide[]>([]);
  const [draft, setDraft] = useState<AnnotationItem | null>(null);
  const [editor, setEditor] = useState<TextEditor | null>(null);
  const [hoverText, setHoverText] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<PanState | null>(null);
  const draftRef = useRef<AnnotationItem | null>(null);
  const editorRef = useRef<TextEditor | null>(null);
  const view: CropView = fitView(bounds, box, scale.zoom, scale.pan);
  const blurItems = useMemo<AnnotationItem[]>(() => items.filter(isBlurItem), [items]);

  const paintedItems = useMemo<AnnotationItem[]>(
    () => (editor?.editingId ? items.filter((item) => item.id !== editor.editingId) : items),
    [editor?.editingId, items],
  );
  const blurSigma = blurItems.length > 0 ? blurSigmaFor(blurItems[0]?.size ?? size) : 0;

  const containerBox = useCallback<() => CropBounds>((): CropBounds => {
    const element = containerRef.current;

    if (!element) return { width: 0, height: 0 };
    const rect = element.getBoundingClientRect();

    return {
      width: rect.width || element.clientWidth,
      height: rect.height || element.clientHeight,
    };
  }, []);

  const measure = useCallback<() => void>(() => {
    const next = containerBox();

    if (!next.width || !next.height) return;
    setBox((previous) =>
      previous.width === next.width && previous.height === next.height ? previous : next,
    );
  }, [containerBox]);

  useEffect(() => {
    measure();
    const task = scheduleTask("raf", 0, measure);
    const element = containerRef.current;

    if (!element || typeof ResizeObserver === "undefined") {
      return () => task.cancel();
    }

    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => {
      task.cancel();
      observer.disconnect();
    };
  }, [measure]);

  const setCurrentDraft = (next: AnnotationItem | null) => {
    draftRef.current = next;
    setDraft(next);
  };

  const toSource = (clientX: number, clientY: number): CropPoint => {
    const rect = containerRef.current?.getBoundingClientRect();
    const current = view.scale > 0 ? view.scale : 1;

    return {
      x: (clientX - (rect?.left ?? 0) - view.left) / current,
      y: (clientY - (rect?.top ?? 0) - view.top) / current,
    };
  };

  return {
    guides,
    setGuides,
    editor,
    setEditor,
    hoverText,
    setHoverText,
    containerRef,
    surfaceRef,
    inkRef,
    maskRef,
    inputRef,
    dragRef,
    panRef,
    draftRef,
    editorRef,
    draft,
    paintedItems,
    view,
    blurSigma,
    containerBox,
    measure,
    setCurrentDraft,
    toSource,
  };
}
