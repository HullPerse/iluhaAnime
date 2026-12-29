import { useCallback } from "react";

import { measureText } from "@/lib/core/graphics/annotation.draw.utils";
import { nextAnnotationId } from "@/lib/core/graphics/annotation.utils";
import type { CommitEditorOptions } from "@/types/ui/screenshot/commit";

export function useCommitEditor({
  color,
  family,
  items,
  onCommit,
  editorRef,
  inkRef,
  setEditor,
}: CommitEditorOptions) {
  const commitEditor = useCallback<() => void>(() => {
    const current = editorRef.current;
    editorRef.current = null;
    setEditor(null);
    const text = current?.value.trim() ?? "";

    if (!current || text.length === 0) return;
    const measured = measureText(
      inkRef.current?.getContext("2d") ?? null,
      family,
      current.size,
      text,
    );

    if (current.editingId) {
      onCommit(
        items.map((item) =>
          item.id === current.editingId && item.kind === "text"
            ? { ...item, text, width: measured.width, height: measured.height }
            : item,
        ),
      );

      return;
    }

    onCommit([
      ...items,
      {
        id: nextAnnotationId(),
        kind: "text",
        color,
        size: current.size,
        point: current.point,
        text,
        width: measured.width,
        height: measured.height,
      },
    ]);
  }, [color, family, items, onCommit, editorRef, inkRef, setEditor]);

  return { commitEditor };
}
