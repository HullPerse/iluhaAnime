import type {
  ChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
} from "react";
import { useCallback } from "react";

import { TEXT_HIT_PADDING } from "@/config/graphics/screenshot.config";
import { hitTestText } from "@/lib/core/graphics/annotation.utils";
import type { StageTextOptions } from "@/types/ui/screenshot/stage";

export function useStageTextEditor({
  editorRef,
  setEditor,
  commitEditor,
  tool,
  items,
  toSource,
}: StageTextOptions) {
  const handleEditorKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      editorRef.current = null;
      setEditor(null);

      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      commitEditor();
    }
  };

  const handleDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (tool !== "select") return;

    const isEditorTarget =
      event.target instanceof HTMLElement && event.target.dataset.textEditor === "true";

    if (isEditorTarget) return;
    const hit = hitTestText(items, toSource(event.clientX, event.clientY), TEXT_HIT_PADDING);

    if (!hit) return;
    event.preventDefault();
    editorRef.current = { point: hit.point, value: hit.text, editingId: hit.id, size: hit.size };
    setEditor(editorRef.current);
  };

  const handleCommitEditor = useCallback<() => void>(() => commitEditor(), [commitEditor]);
  const handleChange = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >(
    (event) => {
      const current = editorRef.current;
      const next = current ? { ...current, value: event.target.value } : current;
      editorRef.current = next;
      setEditor(next);
    },
    [editorRef, setEditor],
  );

  return {
    handleEditorKeyDown,
    handleDoubleClick,
    handleCommitEditor,
    handleChange,
  };
}
