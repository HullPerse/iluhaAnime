import type { Dispatch, RefObject, SetStateAction } from "react";

import type { AnnotationItem } from "@/types/core/screenshot";
import type { TextEditor } from "@/types/core/stage.screenshot";

export interface CommitEditorOptions {
  color: string;
  family: string;
  items: AnnotationItem[];
  onCommit: (items: AnnotationItem[]) => void;
  editorRef: RefObject<TextEditor | null>;
  inkRef: RefObject<HTMLCanvasElement | null>;
  setEditor: Dispatch<SetStateAction<TextEditor | null>>;
}
